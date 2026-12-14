<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

interface Sample {
  ts: string;
  status: 'ok' | 'degraded' | 'down';
  ms: number | null;
}

interface ProbeItem {
  id: string;
  group: 'web3' | 'ai';
  chain: string;
  name: string;
  url: string;
  kind: 'evm' | 'solana' | 'http';
  status: 'ok' | 'degraded' | 'down';
  ms: number | null;
  code: number | null;
  block: number | null;
  lag: number | null;
  reason: string;
  uptime_pct: number;
  avg_ms: number | null;
  p95_ms: number | null;
  samples: number;
  history: Sample[];
}

interface ObservatoryData {
  ts: string;
  region: string;
  interval_sec: number;
  summary: {
    total: number;
    ok: number;
    degraded: number;
    down: number;
    healthy_pct: number;
    chains: number;
    fastest_rpc: { chain: string; name: string; ms: number } | null;
  };
  chain_heads: Record<string, number>;
  web3: ProbeItem[];
  ai: ProbeItem[];
  refreshed?: boolean;
}

const tab = ref<'web3' | 'ai' | 'api'>('web3');
const selectedChain = ref<string>('All');
const data = ref<ObservatoryData | null>(null);
const loading = ref(true);
const refreshing = ref(false);
const error = ref('');
const notice = ref('');
const copied = ref('');
let timer: ReturnType<typeof setInterval> | undefined;

const chains = computed(() => {
  const list = data.value?.web3.map((x) => x.chain) || [];
  return ['All', ...Array.from(new Set(list))];
});

const filteredWeb3 = computed(() => {
  const list = data.value?.web3 || [];
  if (selectedChain.value === 'All') return list;
  return list.filter((x) => x.chain === selectedChain.value);
});

const aiGroups = computed(() => {
  const list = data.value?.ai || [];
  const groups = new Map<string, ProbeItem[]>();
  for (const item of list) {
    const arr = groups.get(item.chain) || [];
    arr.push(item);
    groups.set(item.chain, arr);
  }
  return Array.from(groups.entries()).map(([name, items]) => ({ name, items }));
});

function statusClass(s: ProbeItem['status']) {
  if (s === 'ok') return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (s === 'degraded') return 'bg-amber-50 text-amber-700 ring-amber-200';
  return 'bg-rose-50 text-rose-700 ring-rose-200';
}

function statusDot(s: Sample['status']) {
  if (s === 'ok') return 'bg-emerald-500';
  if (s === 'degraded') return 'bg-amber-400';
  return 'bg-rose-500';
}

function statusText(s: ProbeItem['status']) {
  if (s === 'ok') return 'Operational';
  if (s === 'degraded') return 'Degraded';
  return 'Down';
}

function barHeight(ms: number | null) {
  if (ms === null) return '22%';
  const pct = Math.min(100, Math.max(20, Math.round((ms / 1500) * 100)));
  return `${pct}%`;
}

function fmtNum(n: number | null) {
  return n === null ? '—' : n.toLocaleString('en-US');
}

function fmtTime(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-US', { hour12: false });
}

async function copyText(text: string, id: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = id;
    setTimeout(() => {
      if (copied.value === id) copied.value = '';
    }, 1500);
  } catch {
    copied.value = '';
  }
}

async function load() {
  try {
    const r = await fetch('/api/ai/observatory', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    data.value = (await r.json()) as ObservatoryData;
    error.value = '';
  } catch (e) {
    error.value = `Failed to load live probe data (${(e as Error).message}).`;
  } finally {
    loading.value = false;
  }
}

async function manualRefresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  notice.value = '';
  try {
    const r = await fetch('/api/ai/observatory/refresh', { method: 'POST' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const body = (await r.json()) as ObservatoryData;
    data.value = body;
    notice.value = body.refreshed
      ? 'Live probe completed.'
      : 'Cached snapshot returned (30s global cooldown active).';
    error.value = '';
  } catch (e) {
    error.value = `Refresh failed (${(e as Error).message}).`;
  } finally {
    refreshing.value = false;
  }
}

onMounted(() => {
  load();
  timer = setInterval(load, 30_000);
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Top KPI Strip -->
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">Overall Health</p>
        <p class="mt-2 text-3xl font-bold text-slate-900">
          {{ data ? `${data.summary.healthy_pct}%` : '—' }}
        </p>
        <p class="mt-1 text-xs text-slate-500">
          <span v-if="data">
            {{ data.summary.ok }} ok · {{ data.summary.degraded }} degraded ·
            {{ data.summary.down }} down
          </span>
          <span v-else>Loading probe metrics...</span>
        </p>
      </div>

      <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Web3 Chains Tracked
        </p>
        <p class="mt-2 text-3xl font-bold text-slate-900">
          {{ data ? data.summary.chains : '—' }}
        </p>
        <p class="mt-1 text-xs text-slate-500">Live eth_blockNumber &amp; getSlot sync lag check</p>
      </div>

      <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">Fastest Public RPC</p>
        <p class="mt-2 text-2xl font-bold text-emerald-700">
          {{ data?.summary.fastest_rpc ? `${data.summary.fastest_rpc.ms} ms` : '—' }}
        </p>
        <p class="mt-1 truncate text-xs text-slate-500">
          {{
            data?.summary.fastest_rpc
              ? `${data.summary.fastest_rpc.chain} · ${data.summary.fastest_rpc.name}`
              : 'Waiting for first sample'
          }}
        </p>
      </div>

      <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p class="text-xs font-medium tracking-wide text-slate-500 uppercase">Probe Node</p>
        <p class="mt-2 text-lg font-bold text-slate-900">
          {{ data?.region || 'Asia-Pacific (HK)' }}
        </p>
        <p class="mt-1 text-xs text-slate-500">
          Last probe: {{ fmtTime(data?.ts) }} · Auto 2m cycle
        </p>
      </div>
    </div>

    <!-- Controls Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          class="rounded-lg px-4 py-2 text-sm font-medium transition"
          :class="
            tab === 'web3'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="tab = 'web3'"
        >
          Web3 Public RPCs ({{ data?.web3.length ?? 0 }})
        </button>
        <button
          type="button"
          class="rounded-lg px-4 py-2 text-sm font-medium transition"
          :class="
            tab === 'ai'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="tab = 'ai'"
        >
          AI APIs &amp; Cloud Infra ({{ data?.ai.length ?? 0 }})
        </button>
        <button
          type="button"
          class="rounded-lg px-4 py-2 text-sm font-medium transition"
          :class="
            tab === 'api'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="tab = 'api'"
        >
          Public JSON API
        </button>
      </div>

      <div class="flex items-center gap-3">
        <span v-if="notice" class="text-xs text-slate-500">{{ notice }}</span>
        <button
          type="button"
          :disabled="refreshing"
          class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
          @click="manualRefresh"
        >
          {{ refreshing ? 'Probing...' : 'Probe Now' }}
        </button>
      </div>
    </div>

    <div
      v-if="error"
      class="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200"
    >
      {{ error }}
    </div>

    <div
      v-if="loading"
      class="rounded-2xl bg-white p-12 text-center text-sm text-slate-500 ring-1 ring-slate-200"
    >
      Running live JSON-RPC &amp; HTTPS probes...
    </div>

    <!-- Tab 1: Web3 Public RPCs -->
    <section v-else-if="tab === 'web3' && data" class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="c in chains"
          :key="c"
          type="button"
          class="rounded-full px-3.5 py-1.5 text-xs font-semibold transition ring-1"
          :class="
            selectedChain === c
              ? 'bg-slate-900 text-white ring-slate-900'
              : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
          "
          @click="selectedChain = c"
        >
          {{ c }}
          <span v-if="c !== 'All' && data.chain_heads[c]" class="ml-1 font-mono opacity-70">
            #{{ fmtNum(data.chain_heads[c]) }}
          </span>
        </button>
      </div>

      <div class="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <table class="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead class="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
            <tr>
              <th class="px-4 py-3">Chain / Provider</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3">Block / Slot</th>
              <th class="px-4 py-3">Sync Lag</th>
              <th class="px-4 py-3">Latency (Now / P95)</th>
              <th class="px-4 py-3">Uptime</th>
              <th class="px-4 py-3">Recent History</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="item in filteredWeb3" :key="item.id" class="hover:bg-slate-50/70">
              <td class="px-4 py-3.5">
                <div class="flex items-center gap-2">
                  <span
                    class="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700"
                  >
                    {{ item.chain }}
                  </span>
                  <span class="font-semibold text-slate-900">{{ item.name }}</span>
                </div>
                <div class="mt-1 flex items-center gap-2">
                  <code class="text-xs text-slate-500">{{ item.url }}</code>
                  <button
                    type="button"
                    class="text-xs font-medium text-amber-700 hover:text-amber-800"
                    @click="copyText(item.url, item.id)"
                  >
                    {{ copied === item.id ? 'Copied' : 'Copy' }}
                  </button>
                </div>
              </td>
              <td class="px-4 py-3.5">
                <span
                  class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1"
                  :class="statusClass(item.status)"
                >
                  {{ statusText(item.status) }}
                </span>
                <p v-if="item.reason" class="mt-1 text-xs text-slate-500">{{ item.reason }}</p>
              </td>
              <td class="px-4 py-3.5 font-mono text-xs text-slate-800">
                {{ fmtNum(item.block) }}
              </td>
              <td class="px-4 py-3.5 font-mono text-xs">
                <span
                  v-if="item.lag !== null"
                  :class="item.lag === 0 ? 'text-emerald-700' : 'font-semibold text-amber-700'"
                >
                  {{ item.lag === 0 ? '0 (Head)' : `-${item.lag}` }}
                </span>
                <span v-else class="text-slate-400">—</span>
              </td>
              <td class="px-4 py-3.5 font-mono text-xs text-slate-800">
                <span>{{ item.ms !== null ? `${item.ms} ms` : '—' }}</span>
                <span class="text-slate-400">
                  / {{ item.p95_ms !== null ? `${item.p95_ms} ms` : '—' }}</span
                >
              </td>
              <td class="px-4 py-3.5 font-mono text-xs font-semibold text-slate-700">
                {{ item.uptime_pct }}%
              </td>
              <td class="px-4 py-3.5">
                <div class="flex h-6 items-end gap-0.5" :title="`${item.samples} samples`">
                  <span
                    v-for="(h, i) in item.history"
                    :key="i"
                    class="w-1.5 rounded-t-sm"
                    :class="statusDot(h.status)"
                    :style="{ height: barHeight(h.ms) }"
                    :title="`${fmtTime(h.ts)} · ${h.status} · ${h.ms ?? 'timeout'}ms`"
                  ></span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Tab 2: AI APIs & Cloud Infra -->
    <section v-else-if="tab === 'ai' && data" class="space-y-6">
      <div v-for="grp in aiGroups" :key="grp.name" class="space-y-3">
        <h3 class="text-sm font-semibold tracking-wide text-slate-700 uppercase">{{ grp.name }}</h3>
        <div class="grid gap-4 md:grid-cols-2">
          <article
            v-for="item in grp.items"
            :key="item.id"
            class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <h4 class="font-semibold text-slate-900">{{ item.name }}</h4>
                <p class="mt-0.5 break-all font-mono text-xs text-slate-500">{{ item.url }}</p>
              </div>
              <span
                class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1"
                :class="statusClass(item.status)"
              >
                {{ statusText(item.status) }}
              </span>
            </div>

            <div class="mt-4 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-center">
              <div>
                <p class="text-[11px] text-slate-500">Now</p>
                <p class="font-mono text-xs font-semibold text-slate-900">
                  {{ item.ms !== null ? `${item.ms}ms` : '—' }}
                </p>
              </div>
              <div>
                <p class="text-[11px] text-slate-500">P95</p>
                <p class="font-mono text-xs font-semibold text-slate-900">
                  {{ item.p95_ms !== null ? `${item.p95_ms}ms` : '—' }}
                </p>
              </div>
              <div>
                <p class="text-[11px] text-slate-500">HTTP</p>
                <p class="font-mono text-xs font-semibold text-slate-900">
                  {{ item.code ?? 'ERR' }}
                </p>
              </div>
              <div>
                <p class="text-[11px] text-slate-500">Uptime</p>
                <p class="font-mono text-xs font-semibold text-slate-900">{{ item.uptime_pct }}%</p>
              </div>
            </div>

            <div class="mt-3 flex items-center justify-between gap-3">
              <div class="flex h-5 items-end gap-0.5">
                <span
                  v-for="(h, i) in item.history"
                  :key="i"
                  class="w-1.5 rounded-t-sm"
                  :class="statusDot(h.status)"
                  :style="{ height: barHeight(h.ms) }"
                ></span>
              </div>
              <span class="text-xs text-slate-400">
                {{ item.reason || `${item.samples} samples` }}
              </span>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- Tab 3: Public JSON API -->
    <section
      v-else-if="tab === 'api'"
      class="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200"
    >
      <h3 class="text-lg font-bold text-slate-900">Read-Only Public JSON Endpoint</h3>
      <p class="mt-2 text-sm text-slate-600">
        Consume live Web3 RPC sync lag and AI API latency directly in your own scripts, Grafana
        dashboards, or alerting pipelines. Zero authentication required; data refreshes
        automatically every 2 minutes.
      </p>
      <div class="mt-4 rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-200">
        <div class="flex items-center justify-between gap-2">
          <code>curl -s https://ops.liuxd.dev/api/ai/observatory | jq '.summary'</code>
          <button
            type="button"
            class="rounded bg-white/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-white/20"
            @click="
              copyText('curl -s https://ops.liuxd.dev/api/ai/observatory | jq \'.summary\'', 'curl')
            "
          >
            {{ copied === 'curl' ? 'Copied' : 'Copy' }}
          </button>
        </div>
      </div>
      <div class="mt-4 grid gap-3 text-xs text-slate-600 sm:grid-cols-2">
        <div class="rounded-xl bg-slate-50 p-4">
          <p class="font-semibold text-slate-900">How Web3 Sync Lag Works</p>
          <p class="mt-1 leading-relaxed">
            Every probe cycle queries real JSON-RPC methods (<code>eth_blockNumber</code> for EVM,
            <code>getSlot</code> for Solana), finds the highest observed head per chain, and flags
            lagging endpoints as degraded even when HTTP 200 is returned.
          </p>
        </div>
        <div class="rounded-xl bg-slate-50 p-4">
          <p class="font-semibold text-slate-900">How AI API Reachability Works</p>
          <p class="mt-1 leading-relaxed">
            Protected endpoints (such as OpenAI / Anthropic) return HTTP 401/403 without an API key,
            which still verifies DNS, TCP, TLS, and API Gateway reachability. Only 5xx responses or
            timeouts are marked down.
          </p>
        </div>
      </div>
    </section>
  </div>
</template>
