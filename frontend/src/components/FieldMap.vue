<script setup>
defineProps({ columns: { type: Array, required: true } });
</script>

<template>
  <p class="muted">Each column is classified in the browser from its header and a sample of its values. Unknown columns are never assumed safe.</p>
  <table>
    <thead>
      <tr><th>Column</th><th>Level</th><th>Detected as</th><th>Confidence</th><th>Why</th><th>Raw value may leave?</th></tr>
    </thead>
    <tbody>
      <tr v-for="c in columns" :key="c.column">
        <td><code>{{ c.column }}</code></td>
        <td><span class="badge" :class="c.level">{{ c.level }}</span></td>
        <td>{{ c.detectedAs ?? "—" }}</td>
        <td>{{ c.confidence }}</td>
        <td>{{ c.reason }}</td>
        <td>{{ c.rawMayLeave ? "Allowed (not needed)" : "No" }}</td>
      </tr>
    </tbody>
  </table>
</template>
