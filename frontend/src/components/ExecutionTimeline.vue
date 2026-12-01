<script setup>
defineProps({ steps: { type: Array, required: true } });
</script>

<template>
  <p class="muted">
    Decided at runtime from: {{ steps[0].factors.sensitiveColumns }} sensitive column(s) ·
    {{ steps[0].factors.online ? "online" : "offline" }}<template v-if="steps[0].factors.latencyMs != null"> ({{ steps[0].factors.latencyMs }} ms)</template> ·
    consent {{ steps[0].factors.consent ? "given" : "not given" }} ·
    benchmark snapshot {{ steps[0].factors.snapshot ? "cached" : "not cached" }}
  </p>
  <ol class="timeline">
    <li v-for="s in steps" :key="s.operation">
      <div>
        <span class="badge" :class="s.execution">{{ s.execution }}</span>
        <span v-if="s.followUp" class="badge" :class="s.followUp">then {{ s.followUp }}</span>
        <strong>{{ s.label }}</strong>
      </div>
      <ul><li v-for="r in s.reasons" :key="r">{{ r }}</li></ul>
    </li>
  </ol>
</template>
