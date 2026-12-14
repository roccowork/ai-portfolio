<script setup lang="ts">
// Recent auto-remediation records: when alerts fire, the Ops Agent investigates and remediates (with human approval for critical actions).
import { onMounted, ref } from 'vue';
import { getJSON } from '../lib/ai';

interface Item {
  id: number;
  time: string;
  alert: string;
  diagnosis: string;
  action: string;
  mode: string;
  status: string;
  result: string;
  ok: boolean;
}

const items = ref<Item[]>([]);
const loaded = ref(false);
const error = ref('');

onMounted(async () => {
  try {
    items.value = (await getJSON<{ items: Item[] }>('/api/ai/heal/recent')).items;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loaded.value = true;
  }
});
</script>

<template>
  <div>
    <p v-if="!loaded" class="text-sm text-slate-500">Loading...</p>
    <p v-else-if="error" class="text-sm text-red-600">{{ error }}</p>
    <p v-else-if="!items.length" class="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">
      No recent incidents to handle—everything is healthy. Remediation records will appear here
      whenever an alert fires.
    </p>
    <ol v-else class="space-y-4">
      <li
        v-for="it in items"
        :key="it.id"
        class="rounded-xl bg-white p-5 shadow-sm ring-1"
        :class="it.ok ? 'ring-emerald-200' : 'ring-slate-200'"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="font-semibold text-slate-900">
            {{ it.alert }}
            <span class="ml-2 text-sm font-normal text-slate-400">{{ it.time }} (SGT)</span>
          </p>
          <span class="text-sm" :class="it.ok ? 'text-emerald-700' : 'text-slate-600'">{{
            it.status
          }}</span>
        </div>
        <p class="mt-3 text-sm leading-relaxed text-slate-700">{{ it.diagnosis }}</p>
        <p v-if="it.action" class="mt-2 text-sm text-slate-600">
          Action: {{ it.action }}<span class="text-slate-400"> ({{ it.mode }})</span>
        </p>
        <p v-if="it.result" class="mt-1 text-sm text-slate-500">Result: {{ it.result }}</p>
      </li>
    </ol>
  </div>
</template>
