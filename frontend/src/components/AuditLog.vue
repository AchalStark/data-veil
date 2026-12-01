<script setup>
defineProps({ entries: { type: Array, required: true } });
</script>

<template>
  <p class="muted">Everything DataVeil did with your data in this session. Network rows show exactly how many bytes left the browser.</p>
  <table>
    <thead><tr><th>Time</th><th>Kind</th><th>Event</th><th>Bytes sent</th></tr></thead>
    <tbody>
      <tr v-for="(e, i) in entries" :key="i">
        <td>{{ e.at }}</td>
        <td><span class="badge" :class="e.kind">{{ e.kind }}</span></td>
        <td>{{ e.text }}</td>
        <td>{{ e.bytes ?? "" }}</td>
      </tr>
    </tbody>
  </table>
</template>
