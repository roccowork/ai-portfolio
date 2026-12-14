<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  generateMarkdownTable,
  generateTerraform,
  planVpc,
  type NatStrategy,
  type VpcInput,
} from '../lib/vpc';

const form = reactive<VpcInput>({
  name: 'prod-cloud',
  region: 'us-east-1',
  cidr: '10.0.0.0/16',
  azCount: 3,
  natStrategy: 'single',
  eksTags: true,
  tiers: [
    { id: 'public', label: 'Public (ALB / NAT)', enabled: true, prefix: 20, color: 'emerald' },
    {
      id: 'private_app',
      label: 'Private App (EC2 / EKS)',
      enabled: true,
      prefix: 20,
      color: 'sky',
    },
    {
      id: 'private_db',
      label: 'Private DB (RDS / Cache)',
      enabled: true,
      prefix: 24,
      color: 'violet',
    },
  ],
});

const outputTab = ref<'terraform' | 'markdown' | 'json'>('terraform');
const copied = ref(false);

const presets: { label: string; apply: () => void }[] = [
  {
    label: 'Startup Dev ($0 NAT)',
    apply: () => {
      form.cidr = '10.0.0.0/16';
      form.azCount = 2;
      form.natStrategy = 'none';
      form.eksTags = false;
      form.tiers[0].enabled = true;
      form.tiers[0].prefix = 24;
      form.tiers[1].enabled = true;
      form.tiers[1].prefix = 24;
      form.tiers[2].enabled = true;
      form.tiers[2].prefix = 24;
    },
  },
  {
    label: 'Production EKS (3 AZ)',
    apply: () => {
      form.cidr = '10.0.0.0/16';
      form.azCount = 3;
      form.natStrategy = 'multi-az';
      form.eksTags = true;
      form.tiers[0].enabled = true;
      form.tiers[0].prefix = 20;
      form.tiers[1].enabled = true;
      form.tiers[1].prefix = 19;
      form.tiers[2].enabled = true;
      form.tiers[2].prefix = 24;
    },
  },
  {
    label: 'Cost-Optimized 2-AZ',
    apply: () => {
      form.cidr = '10.10.0.0/16';
      form.azCount = 2;
      form.natStrategy = 'single';
      form.eksTags = true;
      form.tiers[0].enabled = true;
      form.tiers[0].prefix = 22;
      form.tiers[1].enabled = true;
      form.tiers[1].prefix = 20;
      form.tiers[2].enabled = true;
      form.tiers[2].prefix = 24;
    },
  },
];

const regions = [
  'us-east-1',
  'us-west-2',
  'eu-central-1',
  'eu-west-1',
  'ap-southeast-1',
  'ap-northeast-1',
  'ap-southeast-2',
];

const plan = computed(() => planVpc(form));
const terraformCode = computed(() => generateTerraform(form, plan.value));
const markdownCode = computed(() => generateMarkdownTable(form, plan.value));
const jsonCode = computed(() =>
  JSON.stringify(
    {
      name: form.name,
      region: form.region,
      cidr: form.cidr,
      natStrategy: form.natStrategy,
      estimatedNatMonthlyUsd: plan.value.estimatedNatMonthlyUsd,
      subnets: plan.value.subnets.map((s) => ({
        name: s.name,
        tier: s.tierId,
        az: s.az,
        cidr: s.cidr,
        awsUsableIps: s.awsUsableIps,
      })),
    },
    null,
    2,
  ),
);

const activeCode = computed(() => {
  if (outputTab.value === 'terraform') return terraformCode.value;
  if (outputTab.value === 'markdown') return markdownCode.value;
  return jsonCode.value;
});

function tierBadge(color: string) {
  if (color === 'emerald') return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
  if (color === 'sky') return 'bg-sky-50 text-sky-700 ring-sky-200';
  return 'bg-violet-50 text-violet-700 ring-violet-200';
}

function tierBar(color: string) {
  if (color === 'emerald') return 'bg-emerald-500';
  if (color === 'sky') return 'bg-sky-500';
  return 'bg-violet-500';
}

function setNat(s: NatStrategy) {
  form.natStrategy = s;
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(activeCode.value);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    copied.value = false;
  }
}

function downloadTerraform() {
  const blob = new Blob([terraformCode.value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${form.name || 'vpc'}.tf`;
  a.click();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <div class="space-y-8">
    <!-- Presets -->
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase"
        >Quick Presets:</span
      >
      <button
        v-for="p in presets"
        :key="p.label"
        type="button"
        class="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-900 hover:text-white"
        @click="p.apply"
      >
        {{ p.label }}
      </button>
    </div>

    <div class="grid gap-6 lg:grid-cols-12">
      <!-- Left: Configuration Panel -->
      <section
        class="space-y-5 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-5"
      >
        <h2 class="text-base font-bold text-slate-900">1. VPC &amp; Architecture Parameters</h2>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-xs font-medium text-slate-600">
            VPC Name
            <input
              v-model="form.name"
              type="text"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </label>
          <label class="block text-xs font-medium text-slate-600">
            AWS Region
            <select
              v-model="form.region"
              class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option v-for="r in regions" :key="r" :value="r">{{ r }}</option>
            </select>
          </label>
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block text-xs font-medium text-slate-600">
            VPC CIDR Block (/16 – /28)
            <input
              v-model="form.cidr"
              type="text"
              placeholder="10.0.0.0/16"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </label>

          <div>
            <span class="block text-xs font-medium text-slate-600">Availability Zones</span>
            <div class="mt-1 grid grid-cols-2 gap-2">
              <button
                v-for="n in [2, 3] as const"
                :key="n"
                type="button"
                class="rounded-lg py-2 text-sm font-semibold ring-1 transition"
                :class="
                  form.azCount === n
                    ? 'bg-slate-900 text-white ring-slate-900'
                    : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                "
                @click="form.azCount = n"
              >
                {{ n }} AZs
              </button>
            </div>
          </div>
        </div>

        <!-- Subnet Tiers -->
        <div class="space-y-3 border-t border-slate-100 pt-4">
          <p class="text-xs font-semibold tracking-wide text-slate-500 uppercase">Subnet Tiers</p>
          <div
            v-for="tier in form.tiers"
            :key="tier.id"
            class="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5"
          >
            <label
              class="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800"
            >
              <input
                v-model="tier.enabled"
                type="checkbox"
                class="size-4 rounded accent-slate-900"
              />
              <span>{{ tier.label }}</span>
            </label>
            <select
              v-model.number="tier.prefix"
              :disabled="!tier.enabled"
              class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-800 disabled:opacity-40"
            >
              <option v-for="p in [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28]" :key="p" :value="p">
                /{{ p }} ({{ (2 ** (32 - p) - 5).toLocaleString() }} IPs)
              </option>
            </select>
          </div>
        </div>

        <!-- FinOps NAT Gateway Selector -->
        <div class="space-y-2 border-t border-slate-100 pt-4">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              NAT Gateway (FinOps Trade-Off)
            </span>
            <span class="font-mono text-xs font-bold text-amber-700">
              Est. ${{ plan.estimatedNatMonthlyUsd.toFixed(2) }}/mo
            </span>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <button
              type="button"
              class="rounded-lg px-2 py-2 text-xs font-semibold ring-1 transition"
              :class="
                form.natStrategy === 'none'
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
              "
              @click="setNat('none')"
            >
              None ($0)
            </button>
            <button
              type="button"
              class="rounded-lg px-2 py-2 text-xs font-semibold ring-1 transition"
              :class="
                form.natStrategy === 'single'
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
              "
              @click="setNat('single')"
            >
              Single (~$33)
            </button>
            <button
              type="button"
              class="rounded-lg px-2 py-2 text-xs font-semibold ring-1 transition"
              :class="
                form.natStrategy === 'multi-az'
                  ? 'bg-slate-900 text-white ring-slate-900'
                  : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
              "
              @click="setNat('multi-az')"
            >
              Multi-AZ HA
            </button>
          </div>
        </div>

        <label
          class="flex cursor-pointer items-center gap-2.5 border-t border-slate-100 pt-4 text-xs font-medium text-slate-700"
        >
          <input v-model="form.eksTags" type="checkbox" class="size-4 rounded accent-slate-900" />
          Include EKS Load Balancer auto-discovery tags (<code>kubernetes.io/role/elb</code>)
        </label>
      </section>

      <!-- Right: Visual CIDR Map & Table -->
      <section
        class="space-y-5 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-7"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-bold text-slate-900">2. Visual Subnet Allocation</h2>
          <span v-if="plan.valid" class="font-mono text-xs text-slate-500">
            {{ plan.usedIps.toLocaleString() }} / {{ plan.vpcTotalIps.toLocaleString() }} IPs
            allocated ({{ plan.utilizationPct }}%)
          </span>
        </div>

        <div
          v-if="!plan.valid"
          class="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-200"
        >
          {{ plan.error }}
        </div>

        <template v-else>
          <div
            v-if="plan.warning"
            class="rounded-xl bg-amber-50 px-4 py-2.5 text-xs text-amber-800 ring-1 ring-amber-200"
          >
            {{ plan.warning }}
          </div>

          <!-- Visual Address Bar -->
          <div>
            <div
              class="flex h-7 w-full overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200"
            >
              <div
                v-for="s in plan.subnets"
                :key="s.name"
                class="h-full border-r border-white/60 transition-all"
                :class="tierBar(s.color)"
                :style="{ width: `${Math.max(1.5, (s.totalIps / plan.vpcTotalIps) * 100)}%` }"
                :title="`${s.name}: ${s.cidr} (${s.awsUsableIps} AWS usable IPs)`"
              ></div>
            </div>
            <p class="mt-1.5 text-[11px] text-slate-500">
              Gray area = unallocated spare CIDR space reserved for future tiers or peering. AWS
              reserves 5 IPs per subnet (.0, .1, .2, .3, broadcast).
            </p>
          </div>

          <!-- Subnet Breakdown Table -->
          <div class="overflow-x-auto rounded-xl ring-1 ring-slate-200">
            <table class="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead class="bg-slate-50 font-semibold text-slate-500 uppercase">
                <tr>
                  <th class="px-3 py-2.5">Subnet</th>
                  <th class="px-3 py-2.5">AZ</th>
                  <th class="px-3 py-2.5">CIDR</th>
                  <th class="px-3 py-2.5">AWS Usable Range</th>
                  <th class="px-3 py-2.5 text-right">Usable IPs</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="s in plan.subnets" :key="s.name" class="hover:bg-slate-50">
                  <td class="px-3 py-2.5">
                    <span
                      class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1"
                      :class="tierBadge(s.color)"
                    >
                      {{ s.tierLabel.split(' ')[0] }}
                    </span>
                    <span class="ml-1.5 font-mono text-slate-800">{{ s.name }}</span>
                  </td>
                  <td class="px-3 py-2.5 font-mono text-slate-600">{{ s.az }}</td>
                  <td class="px-3 py-2.5 font-mono font-semibold text-slate-900">{{ s.cidr }}</td>
                  <td class="px-3 py-2.5 font-mono text-slate-600">
                    {{ s.firstUsable }} – {{ s.lastUsable }}
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono font-semibold text-slate-800">
                    {{ s.awsUsableIps.toLocaleString() }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </div>

    <!-- Bottom: Export Code Panel -->
    <section class="rounded-2xl bg-slate-950 p-6 text-slate-100 shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="inline-flex rounded-lg bg-white/10 p-1 text-xs font-semibold">
          <button
            type="button"
            class="rounded-md px-3 py-1.5 transition"
            :class="
              outputTab === 'terraform'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            "
            @click="outputTab = 'terraform'"
          >
            Terraform HCL (vpc.tf)
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 transition"
            :class="
              outputTab === 'markdown'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            "
            @click="outputTab = 'markdown'"
          >
            Markdown Table
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1.5 transition"
            :class="
              outputTab === 'json'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            "
            @click="outputTab = 'json'"
          >
            JSON
          </button>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="rounded-lg bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            @click="copyCode"
          >
            {{ copied ? 'Copied!' : 'Copy Code' }}
          </button>
          <button
            v-if="outputTab === 'terraform' && plan.valid"
            type="button"
            class="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
            @click="downloadTerraform"
          >
            Download .tf
          </button>
        </div>
      </div>

      <pre
        class="mt-4 max-h-[460px] overflow-auto rounded-xl bg-black/40 p-4 font-mono text-xs leading-relaxed text-slate-200"
      ><code>{{ activeCode }}</code></pre>
    </section>
  </div>
</template>
