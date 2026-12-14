import { describe, expect, it } from 'vitest';
import { ago, isStale, summarize, type Status } from '../src/lib/status';

const now = new Date('2026-10-24T08:00:00Z');
const full: Status = {
  generatedAt: '2026-10-24T07:55:00Z',
  deploys: [
    { time: '2026-10-24T05:00:00Z', sha: 'abc1234', state: 'current' },
    { time: '2026-10-23T05:00:00Z', sha: 'def5678', state: 'replaced' },
  ],
  availability7d: 99.98,
  p95Ms: 42,
  requests7d: 1234,
  backups: [
    { name: 'backup-cloudreve', lastSuccess: '2026-10-23T19:00:00Z' },
    { name: 'backup-goatcounter', lastSuccess: '2026-10-20T19:00:00Z' },
  ],
  certs: [
    { name: 'ops-desk-tls', daysLeft: 61 },
    { name: 'stats-tls', daysLeft: 45 },
  ],
  alerts7d: [],
  errors: [],
};

describe('ago', () => {
  it('formats minutes, hours, and days', () => {
    expect(ago('2026-10-24T07:59:40Z', now)).toBe('just now');
    expect(ago('2026-10-24T07:55:00Z', now)).toBe('5m ago');
    expect(ago('2026-10-24T05:00:00Z', now)).toBe('3h ago');
    expect(ago('2026-10-20T08:00:00Z', now)).toBe('4d ago');
    expect(ago(null, now)).toBe('unknown');
    expect(ago('invalid', now)).toBe('unknown');
  });
});

describe('isStale', () => {
  it('flags timestamps older than 1h or invalid', () => {
    expect(isStale('2026-10-24T07:30:00Z', now)).toBe(false);
    expect(isStale('2026-10-24T06:30:00Z', now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });
});

describe('summarize', () => {
  it('summarizes all available telemetry fields', () => {
    expect(summarize(full, now)).toBe(
      'Last deploy 3h ago (abc1234) · 7d uptime 99.98% · Backups 1/2 OK · Min TLS cert 45d left · 0 alerts (7d) · Updated 5m ago',
    );
  });
  it('skips unavailable fields cleanly', () => {
    const s: Status = {
      ...full,
      deploys: null,
      availability7d: null,
      backups: null,
      certs: null,
      alerts7d: null,
    };
    expect(summarize(s, now)).toBe('Updated 5m ago');
  });
});
