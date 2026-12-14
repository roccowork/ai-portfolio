import { describe, expect, it } from 'vitest';
import {
  generateMarkdownTable,
  generateTerraform,
  intToIp,
  ipToInt,
  planVpc,
  type VpcInput,
} from '../src/lib/vpc';

const baseInput: VpcInput = {
  name: 'prod-infra',
  region: 'us-east-1',
  cidr: '10.0.0.0/16',
  azCount: 3,
  natStrategy: 'single',
  eksTags: true,
  tiers: [
    { id: 'public', label: 'Public (ALB/NAT)', enabled: true, prefix: 20, color: 'emerald' },
    { id: 'private_app', label: 'Private App (EC2/EKS)', enabled: true, prefix: 20, color: 'sky' },
    { id: 'private_db', label: 'Private DB (RDS)', enabled: true, prefix: 24, color: 'violet' },
  ],
};

describe('AWS VPC planner', () => {
  it('converts IPv4 cleanly', () => {
    expect(ipToInt('10.0.0.0')).toBe(0x0a000000);
    expect(intToIp(0x0a000000)).toBe('10.0.0.0');
    expect(ipToInt('999.0.0.1')).toBeNull();
  });

  it('allocates non-overlapping aligned subnets with AWS 5-IP reservation', () => {
    const plan = planVpc(baseInput);
    expect(plan.valid).toBe(true);
    expect(plan.subnets).toHaveLength(9);
    expect(plan.subnets[0].cidr).toBe('10.0.0.0/20');
    expect(plan.subnets[0].awsUsableIps).toBe(4091); // 4096 - 5
    expect(plan.subnets[0].firstUsable).toBe('10.0.0.4');
    expect(plan.subnets[1].cidr).toBe('10.0.16.0/20');
    expect(plan.subnets[6].cidr).toBe('10.0.96.0/24');
    expect(plan.subnets[6].awsUsableIps).toBe(251); // 256 - 5
    expect(plan.estimatedNatMonthlyUsd).toBe(32.85);
  });

  it('detects overflow when VPC CIDR is too small', () => {
    const small = planVpc({ ...baseInput, cidr: '10.0.0.0/22' });
    expect(small.valid).toBe(false);
    expect(small.error).toContain('prefix');
  });

  it('generates valid Terraform HCL with single vs multi-AZ NAT and EKS tags', () => {
    const plan = planVpc(baseInput);
    const hcl = generateTerraform(baseInput, plan);
    expect(hcl).toContain('resource "aws_vpc" "main"');
    expect(hcl).toContain('"kubernetes.io/role/elb" = "1"');
    expect(hcl).toContain('resource "aws_nat_gateway" "main"');
    expect(hcl).toContain('resource "aws_db_subnet_group" "main"');

    const md = generateMarkdownTable(baseInput, plan);
    expect(md).toContain('| `prod-infra-public-a` |');
  });
});
