// /status.json types and formatting helpers (generated every 10 minutes by status CronJob).

export interface Deploy {
  time: string | null;
  sha: string;
  state: 'current' | 'not-ready' | 'replaced';
}

export interface Status {
  generatedAt: string;
  deploys: Deploy[] | null;
  availability7d: number | null;
  p95Ms: number | null;
  requests7d: number | null;
  backups: { name: string; lastSuccess: string }[] | null;
  certs: { name: string; daysLeft: number | null }[] | null;
  alerts7d: { name: string; severity: string; minutes: number }[] | null;
  errors: string[];
}

export const STALE_MS = 60 * 60 * 1000;
export const BACKUP_STALE_MS = 26 * 60 * 60 * 1000;

export function ago(iso: string | null, now: Date): string {
  if (!iso) return 'unknown';
  const ms = now.getTime() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return 'unknown';
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function isStale(iso: string | null, now: Date, limit = STALE_MS): boolean {
  if (!iso) return true;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) || now.getTime() - t > limit;
}

export function summarize(s: Status, now: Date): string {
  const parts: string[] = [];
  const latest = s.deploys?.[0];
  if (latest) parts.push(`Last deploy ${ago(latest.time, now)} (${latest.sha})`);
  if (s.availability7d !== null) parts.push(`7d uptime ${s.availability7d}%`);
  if (s.backups?.length) {
    const ok = s.backups.filter((b) => !isStale(b.lastSuccess, now, BACKUP_STALE_MS)).length;
    parts.push(`Backups ${ok}/${s.backups.length} OK`);
  }
  if (s.certs?.length) {
    const min = Math.min(...s.certs.map((c) => c.daysLeft ?? Infinity));
    if (Number.isFinite(min)) parts.push(`Min TLS cert ${min}d left`);
  }
  if (s.alerts7d)
    parts.push(s.alerts7d.length ? `${s.alerts7d.length} alert types (7d)` : '0 alerts (7d)');
  parts.push(`Updated ${ago(s.generatedAt, now)}`);
  return parts.join(' · ');
}
