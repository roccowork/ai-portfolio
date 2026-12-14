/**
 * AWS VPC CIDR Subnet Planner & Production Terraform HCL Generator.
 *
 * Pure deterministic IPv4 bitwise calculations (no external dependencies).
 * Accounts for AWS's 5 reserved IP addresses per subnet (.0, .1, .2, .3, broadcast).
 */

export type NatStrategy = 'single' | 'multi-az' | 'none';

export interface TierConfig {
  id: 'public' | 'private_app' | 'private_db';
  label: string;
  enabled: boolean;
  prefix: number; // e.g., 20, 22, 24
  color: string;
}

export interface VpcInput {
  name: string;
  region: string;
  cidr: string;
  azCount: 2 | 3;
  natStrategy: NatStrategy;
  eksTags: boolean;
  tiers: TierConfig[];
}

export interface PlannedSubnet {
  tierId: TierConfig['id'];
  tierLabel: string;
  name: string;
  az: string;
  cidr: string;
  networkIp: string;
  firstUsable: string;
  lastUsable: string;
  broadcastIp: string;
  totalIps: number;
  awsUsableIps: number;
  startInt: number;
  endInt: number;
  color: string;
}

export interface PlanResult {
  valid: boolean;
  error?: string;
  warning?: string;
  vpcStart: number;
  vpcEnd: number;
  vpcTotalIps: number;
  usedIps: number;
  utilizationPct: number;
  subnets: PlannedSubnet[];
  estimatedNatMonthlyUsd: number;
}

const NAT_HOURLY_USD = 0.045;
const HOURS_PER_MONTH = 730;

export function ipToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let acc = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    acc = (acc * 256 + n) >>> 0;
  }
  return acc >>> 0;
}

export function intToIp(num: number): string {
  const n = num >>> 0;
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function isRfc1918(startInt: number, endInt: number): boolean {
  const ranges: [number, number][] = [
    [0x0a000000, 0x0affffff], // 10.0.0.0/8
    [0xac100000, 0xac1fffff], // 172.16.0.0/12
    [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16
  ];
  return ranges.some(([lo, hi]) => startInt >= lo && endInt <= hi);
}

export function parseCidr(
  cidr: string,
): { ip: number; prefix: number; network: number; broadcast: number; size: number } | null {
  const m = cidr.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
  if (!m) return null;
  const ip = ipToInt(m[1]);
  const prefix = Number(m[2]);
  if (ip === null || prefix < 0 || prefix > 32) return null;
  const size = prefix === 0 ? 0x100000000 : 2 ** (32 - prefix);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (ip & mask) >>> 0;
  const broadcast = (network + size - 1) >>> 0;
  return { ip, prefix, network, broadcast, size };
}

export function estimateNatCost(
  strategy: NatStrategy,
  azCount: number,
  hasPrivate: boolean,
): number {
  if (!hasPrivate || strategy === 'none') return 0;
  const count = strategy === 'multi-az' ? azCount : 1;
  return Math.round(count * NAT_HOURLY_USD * HOURS_PER_MONTH * 100) / 100;
}

export function planVpc(input: VpcInput): PlanResult {
  const empty = (error: string): PlanResult => ({
    valid: false,
    error,
    vpcStart: 0,
    vpcEnd: 0,
    vpcTotalIps: 0,
    usedIps: 0,
    utilizationPct: 0,
    subnets: [],
    estimatedNatMonthlyUsd: 0,
  });

  const parsed = parseCidr(input.cidr);
  if (!parsed) return empty('Invalid CIDR format. Example: 10.0.0.0/16');
  if (parsed.prefix < 16 || parsed.prefix > 28) {
    return empty('AWS VPC CIDR prefix must be between /16 and /28.');
  }

  const activeTiers = input.tiers.filter((t) => t.enabled);
  if (!activeTiers.length) return empty('Enable at least one subnet tier.');

  for (const t of activeTiers) {
    if (t.prefix < parsed.prefix || t.prefix > 28) {
      return empty(`${t.label} prefix /${t.prefix} must be between /${parsed.prefix} and /28.`);
    }
  }

  const azLetters = ['a', 'b', 'c'].slice(0, input.azCount);
  const subnets: PlannedSubnet[] = [];
  let cursor = parsed.network;
  let usedIps = 0;

  for (const tier of activeTiers) {
    const blockSize = 2 ** (32 - tier.prefix);
    for (const letter of azLetters) {
      // Align cursor to block boundary so CIDR is strictly valid
      const rem = cursor % blockSize;
      if (rem !== 0) cursor += blockSize - rem;
      const end = cursor + blockSize - 1;
      if (end > parsed.broadcast) {
        return empty(
          `Not enough IP space in ${intToIp(parsed.network)}/${parsed.prefix} for ${tier.label} (/${tier.prefix} × ${input.azCount} AZ). Try a larger VPC CIDR or smaller subnet prefix.`,
        );
      }
      subnets.push({
        tierId: tier.id,
        tierLabel: tier.label,
        name: `${input.name}-${tier.id.replace('_', '-')}-${letter}`,
        az: `${input.region}${letter}`,
        cidr: `${intToIp(cursor)}/${tier.prefix}`,
        networkIp: intToIp(cursor),
        // AWS reserves .0 (network), .1 (VPC router), .2 (DNS), .3 (future), and broadcast
        firstUsable: intToIp(cursor + 4),
        lastUsable: intToIp(end - 1),
        broadcastIp: intToIp(end),
        totalIps: blockSize,
        awsUsableIps: Math.max(0, blockSize - 5),
        startInt: cursor,
        endInt: end,
        color: tier.color,
      });
      usedIps += blockSize;
      cursor = end + 1;
    }
  }

  const warning = !isRfc1918(parsed.network, parsed.broadcast)
    ? 'CIDR is outside standard RFC 1918 private ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16).'
    : parsed.ip !== parsed.network
      ? `Host bits were normalized to network boundary ${intToIp(parsed.network)}/${parsed.prefix}.`
      : undefined;

  const hasPrivate = activeTiers.some((t) => t.id !== 'public');
  return {
    valid: true,
    warning,
    vpcStart: parsed.network,
    vpcEnd: parsed.broadcast,
    vpcTotalIps: parsed.size,
    usedIps,
    utilizationPct: Math.round((usedIps / parsed.size) * 1000) / 10,
    subnets,
    estimatedNatMonthlyUsd: estimateNatCost(input.natStrategy, input.azCount, hasPrivate),
  };
}

export function generateTerraform(input: VpcInput, plan: PlanResult): string {
  if (!plan.valid) return `# Fix CIDR configuration error first:\n# ${plan.error}`;

  const safeName = input.name.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'prod-vpc';
  const vpcCidr = `${intToIp(plan.vpcStart)}/${parseCidr(input.cidr)?.prefix ?? 16}`;
  const pub = plan.subnets.filter((s) => s.tierId === 'public');
  const app = plan.subnets.filter((s) => s.tierId === 'private_app');
  const db = plan.subnets.filter((s) => s.tierId === 'private_db');
  const hasPrivate = app.length > 0 || db.length > 0;
  const natCount =
    !hasPrivate || input.natStrategy === 'none' || pub.length === 0
      ? 0
      : input.natStrategy === 'multi-az'
        ? pub.length
        : 1;

  const lines: string[] = [
    `# Generated by ops.liuxd.dev AWS VPC Planner`,
    `# Region: ${input.region} | VPC CIDR: ${vpcCidr} | NAT: ${input.natStrategy} (~$${plan.estimatedNatMonthlyUsd}/mo)`,
    ``,
    `terraform {`,
    `  required_version = ">= 1.6.0"`,
    `  required_providers {`,
    `    aws = {`,
    `      source  = "hashicorp/aws"`,
    `      version = "~> 5.0"`,
    `    }`,
    `  }`,
    `}`,
    ``,
    `provider "aws" {`,
    `  region = "${input.region}"`,
    `}`,
    ``,
    `locals {`,
    `  name = "${safeName}"`,
    `  common_tags = {`,
    `    ManagedBy = "terraform"`,
    `    Project   = "${safeName}"`,
    `  }`,
    `}`,
    ``,
    `resource "aws_vpc" "main" {`,
    `  cidr_block           = "${vpcCidr}"`,
    `  enable_dns_support   = true`,
    `  enable_dns_hostnames = true`,
    ``,
    `  tags = merge(local.common_tags, {`,
    `    Name = local.name`,
    `  })`,
    `}`,
  ];

  if (pub.length > 0) {
    lines.push(
      ``,
      `resource "aws_internet_gateway" "main" {`,
      `  vpc_id = aws_vpc.main.id`,
      `  tags   = merge(local.common_tags, { Name = "\${local.name}-igw" })`,
      `}`,
      ``,
      `locals {`,
      `  public_subnets = {`,
      ...pub.map((s) => `    "${s.az}" = "${s.cidr}"`),
      `  }`,
      `}`,
      ``,
      `resource "aws_subnet" "public" {`,
      `  for_each                = local.public_subnets`,
      `  vpc_id                  = aws_vpc.main.id`,
      `  availability_zone       = each.key`,
      `  cidr_block              = each.value`,
      `  map_public_ip_on_launch = true`,
      ``,
      `  tags = merge(local.common_tags, {`,
      `    Name = "\${local.name}-public-\${each.key}"`,
      `    Tier = "public"`,
      ...(input.eksTags ? [`    "kubernetes.io/role/elb" = "1"`] : []),
      `  })`,
      `}`,
      ``,
      `resource "aws_route_table" "public" {`,
      `  vpc_id = aws_vpc.main.id`,
      `  route {`,
      `    cidr_block = "0.0.0.0/0"`,
      `    gateway_id = aws_internet_gateway.main.id`,
      `  }`,
      `  tags = merge(local.common_tags, { Name = "\${local.name}-public-rt" })`,
      `}`,
      ``,
      `resource "aws_route_table_association" "public" {`,
      `  for_each       = aws_subnet.public`,
      `  subnet_id      = each.value.id`,
      `  route_table_id = aws_route_table.public.id`,
      `}`,
    );
  }

  if (natCount > 0) {
    const natAzs = pub.slice(0, natCount).map((s) => `"${s.az}"`);
    lines.push(
      ``,
      `# FinOps Note: ${input.natStrategy === 'single' ? 'Single NAT saves ~$33/mo per extra AZ (ideal for dev/staging).' : 'Multi-AZ NAT removes cross-AZ single point of failure (production HA).'}`,
      `resource "aws_eip" "nat" {`,
      `  for_each = toset([${natAzs.join(', ')}])`,
      `  domain   = "vpc"`,
      `  tags     = merge(local.common_tags, { Name = "\${local.name}-nat-eip-\${each.key}" })`,
      `}`,
      ``,
      `resource "aws_nat_gateway" "main" {`,
      `  for_each      = toset([${natAzs.join(', ')}])`,
      `  allocation_id = aws_eip.nat[each.key].id`,
      `  subnet_id     = aws_subnet.public[each.key].id`,
      `  depends_on    = [aws_internet_gateway.main]`,
      `  tags          = merge(local.common_tags, { Name = "\${local.name}-nat-\${each.key}" })`,
      `}`,
    );
  }

  if (app.length > 0) {
    const primaryNatAz = pub[0]?.az ?? '';
    lines.push(
      ``,
      `locals {`,
      `  private_app_subnets = {`,
      ...app.map((s) => `    "${s.az}" = "${s.cidr}"`),
      `  }`,
      `}`,
      ``,
      `resource "aws_subnet" "private_app" {`,
      `  for_each          = local.private_app_subnets`,
      `  vpc_id            = aws_vpc.main.id`,
      `  availability_zone = each.key`,
      `  cidr_block        = each.value`,
      ``,
      `  tags = merge(local.common_tags, {`,
      `    Name = "\${local.name}-app-\${each.key}"`,
      `    Tier = "private-app"`,
      ...(input.eksTags ? [`    "kubernetes.io/role/internal-elb" = "1"`] : []),
      `  })`,
      `}`,
      ``,
      `resource "aws_route_table" "private_app" {`,
      `  for_each = local.private_app_subnets`,
      `  vpc_id   = aws_vpc.main.id`,
      ...(natCount > 0
        ? [
            `  route {`,
            `    cidr_block     = "0.0.0.0/0"`,
            `    nat_gateway_id = aws_nat_gateway.main[${input.natStrategy === 'multi-az' ? 'each.key' : `"${primaryNatAz}"`}].id`,
            `  }`,
          ]
        : []),
      `  tags = merge(local.common_tags, { Name = "\${local.name}-app-rt-\${each.key}" })`,
      `}`,
      ``,
      `resource "aws_route_table_association" "private_app" {`,
      `  for_each       = aws_subnet.private_app`,
      `  subnet_id      = each.value.id`,
      `  route_table_id = aws_route_table.private_app[each.key].id`,
      `}`,
    );
  }

  if (db.length > 0) {
    lines.push(
      ``,
      `locals {`,
      `  private_db_subnets = {`,
      ...db.map((s) => `    "${s.az}" = "${s.cidr}"`),
      `  }`,
      `}`,
      ``,
      `resource "aws_subnet" "private_db" {`,
      `  for_each          = local.private_db_subnets`,
      `  vpc_id            = aws_vpc.main.id`,
      `  availability_zone = each.key`,
      `  cidr_block        = each.value`,
      ``,
      `  tags = merge(local.common_tags, {`,
      `    Name = "\${local.name}-db-\${each.key}"`,
      `    Tier = "private-db"`,
      `  })`,
      `}`,
      ``,
      `resource "aws_db_subnet_group" "main" {`,
      `  name       = "\${local.name}-db-subnets"`,
      `  subnet_ids = values(aws_subnet.private_db)[*].id`,
      `  tags       = merge(local.common_tags, { Name = "\${local.name}-db-subnet-group" })`,
      `}`,
    );
  }

  return lines.join('\n') + '\n';
}

export function generateMarkdownTable(input: VpcInput, plan: PlanResult): string {
  if (!plan.valid) return '';
  const rows = [
    `# VPC Subnet Plan: ${input.name} (${input.cidr}, ${input.region})`,
    ``,
    `| Subnet Name | Tier | AZ | CIDR | Usable Range (AWS) | Usable IPs |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...plan.subnets.map(
      (s) =>
        `| \`${s.name}\` | ${s.tierLabel} | ${s.az} | \`${s.cidr}\` | \`${s.firstUsable} - ${s.lastUsable}\` | ${s.awsUsableIps} |`,
    ),
  ];
  return rows.join('\n') + '\n';
}
