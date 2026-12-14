<script setup lang="ts">
// Four DORA metrics computed from real deployment and incident records (/api/ai/dora, cached 1h). See ai/app/dora.py
import { onMounted, ref } from 'vue';
import { getJSON } from '../lib/ai';

interface Dora {
  days: number;
  deploys: number;
  incidents: number;
  restored: number;
  deploys_per_day: number;
  lead_hours: number | null;
  failure_pct: number | null;
  restore_hours: number | null;
  levels: Record<string, string | null>;
  ts: string;
}

const d = ref<Dora | null>(null);
const err = ref('');
onMounted(async () => {
  try {
    d.value = await getJSON<Dora>('/api/ai/dora');
  } catch (e) {
    err.value = (e as Error).message;
  }
});

const dur = (h: number | null) =>
  h == null
    ? '—'
    : h < 1
      ? `${Math.round(h * 60)} min`
      : h < 48
        ? `${h.toFixed(1)} hrs`
        : `${(h / 24).toFixed(1)} days`;
const LEVEL_LABEL: Record<string, string> = {
  Elite: 'Elite',
  High: 'High',
  Medium: 'Medium',
  Low: 'Low',
  '\u7cbe\u82f1': 'Elite',
  '\u9ad8': 'High',
  '\u4e2d': 'Medium',
  '\u4f4e': 'Low',
};
const levelLabel = (v: string | null | undefined) => (v ? (LEVEL_LABEL[v] ?? v) : '');
const LEVEL_CLASS: Record<string, string> = {
  Elite: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/40',
  High: 'bg-sky-400/15 text-sky-300 ring-sky-400/40',
  Medium: 'bg-amber-400/15 text-amber-300 ring-amber-400/40',
  Low: 'bg-rose-400/15 text-rose-300 ring-rose-400/40',
};
const tiles = (x: Dora) => [
  {
    k: 'deploys_per_day',
    name: 'Deployment Frequency',
    value: `${x.deploys_per_day} / day`,
    what: 'How often code ships to prod. Elite: on-demand, multiple deploys/day',
    how: `${x.deploys} releases: each CI commit bumping an image tag counts as one deploy`,
  },
  {
    k: 'lead_hours',
    name: 'Lead Time for Changes',
    value: dur(x.lead_hours),
    what: 'Commit to production. Elite: less than one day',
    how: 'Median time from commit timestamp to new ReplicaSet creation in cluster',
  },
  {
    k: 'failure_pct',
    name: 'Change Failure Rate',
    value: x.failure_pct == null ? '—' : `${x.failure_pct}%`,
    what: 'Share of releases causing incidents. Elite: under 5%',
    how: 'Deploys followed by a site alert within 1h or later reverted',
  },
  {
    k: 'restore_hours',
    name: 'Mean Time to Restore',
    value: dur(x.restore_hours),
    what: 'Time to recover from an incident. Elite: under 1 hour',
    how:
      x.restored > 0
        ? `Median alert-to-recovery time across ${x.restored} incidents`
        : 'No incidents with recorded recovery times yet',
  },
];
</script>

<template>
  <div class="rounded-3xl bg-slate-900 p-5 text-slate-200 ring-1 ring-white/10 sm:p-8">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="text-sm font-semibold text-white">DORA Metrics: Delivery Speed &amp; Stability</p>
      <p v-if="d" class="text-xs text-slate-400">
        Last {{ d.days }} days of live data · Updated hourly
      </p>
    </div>
    <p v-if="err" class="mt-4 text-sm text-slate-400">Temporarily unavailable: {{ err }}</p>
    <p v-else-if="!d" class="mt-4 text-sm text-slate-400">Calculating...</p>
    <template v-else>
      <div class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div
          v-for="t in tiles(d)"
          :key="t.k"
          class="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-slate-400">{{ t.name }}</span>
            <span
              v-if="d.levels[t.k]"
              class="rounded-full px-2 py-0.5 text-xs ring-1"
              :class="LEVEL_CLASS[levelLabel(d.levels[t.k])]"
              >{{ levelLabel(d.levels[t.k]) }}</span
            >
          </div>
          <div class="mt-1 font-mono text-2xl text-white">{{ t.value }}</div>
          <p class="mt-2 text-xs leading-relaxed text-slate-400">{{ t.what }}</p>
          <p class="mt-1 text-xs leading-relaxed text-slate-500">{{ t.how }}</p>
        </div>
      </div>
      <p class="mt-4 text-xs leading-relaxed text-slate-500">
        Tiers follow the annual DORA report (Elite / High / Medium / Low). This repo was split out
        on 2026-10-29 so the sample window is still short; as a solo project with frequent, un-gated
        deploys, treat the tiers as directional only.
        <a
          class="text-amber-300 hover:underline"
          href="https://github.com/roccowork/ai-portfolio/blob/main/ai/app/dora.py"
          target="_blank"
          rel="noopener"
          >Algorithm ↗</a
        >
      </p>
    </template>
  </div>
</template>
