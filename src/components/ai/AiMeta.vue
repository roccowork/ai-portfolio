<script setup lang="ts">
import type { Meta } from '../../lib/ai';

defineProps<{ meta: Meta }>();
</script>

<template>
  <!-- Surface model, tokens, cost, and latency on every call: cost visibility is step one of LLMOps -->
  <p class="mt-4 border-t border-slate-200 pt-3 font-mono text-xs text-slate-500">
    Model {{ meta.model }} · {{ meta.tokens_in }} in / {{ meta.tokens_out }} out tokens · ~¥{{
      meta.cost.toFixed(5)
    }}
    · {{ meta.seconds }}s
  </p>
</template>
