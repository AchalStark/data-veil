<script setup>
import { computed } from "vue";
import { Bar } from "vue-chartjs";
import { Chart, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";

Chart.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);
Chart.defaults.color = "#8a90a2"; // matches --muted
Chart.defaults.font.family = 'Inter, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

const props = defineProps({ insights: { type: Array, required: true }, meta: { type: Object, required: true } });
const nice = (c) => c.replace(/_/g, " ");
const rupees = (n) => `₹${n.toLocaleString("en-IN")}`;

const chartData = computed(() => ({
  labels: props.insights.map((c) => nice(c.category)),
  datasets: [
    { label: "You", data: props.insights.map((c) => c.your_share), backgroundColor: "#7c6cff", borderRadius: 6 },
    { label: "Similar households (median)", data: props.insights.map((c) => c.band_median), backgroundColor: "#475569", borderRadius: 6 },
  ],
}));
const options = {
  indexAxis: "y", responsive: true, maintainAspectRatio: false,
  scales: { x: { title: { display: true, text: "% of monthly spending" }, grid: { color: "rgba(255,255,255,0.06)" } }, y: { grid: { display: false } } },
  plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.raw}%` } } },
};
const totalSaving = computed(() => props.insights.reduce((s, c) => s + c.potentialMonthlySaving, 0));
</script>

<template>
  <p :class="meta.approximate ? 'warn' : 'muted'">
    <template v-if="meta.approximate">Approximate: compared in your browser against cached public benchmarks ({{ meta.version }}<template v-if="meta.fetchedAt">, fetched {{ new Date(meta.fetchedAt).toLocaleString() }}</template>).</template>
    <template v-else>From the server ({{ meta.version }}). The server saw only shares and bands; merchant names and rupee amounts below were added back in your browser.</template>
  </p>
  <p v-if="totalSaving" class="big">Possible saving: {{ rupees(totalSaving) }} / month</p>
  <div class="chart" :style="{ height: insights.length * 36 + 70 + 'px' }" role="img"
       aria-label="Your spending share by category compared with similar households. The same numbers are in the table below.">
    <Bar :data="chartData" :options="options" />
  </div>
  <table>
    <thead>
      <tr><th>Category</th><th>You</th><th>Median</th><th>Flag</th><th>Your spend</th><th>Top merchants (local)</th><th>Possible saving</th><th>Advice</th></tr>
    </thead>
    <tbody>
      <tr v-for="c in insights" :key="c.category">
        <td>{{ nice(c.category) }}</td>
        <td>{{ c.your_share }}%</td>
        <td>{{ c.band_median }}%</td>
        <td><span class="badge" :class="'flag-' + c.flag">{{ c.flag }}</span></td>
        <td>{{ rupees(c.localSpend) }} <span class="muted">({{ c.localCount }})</span></td>
        <td>{{ c.topMerchants.map((m) => `${m.name} ${rupees(m.amount)}`).join(", ") || "—" }}</td>
        <td>{{ c.potentialMonthlySaving ? rupees(c.potentialMonthlySaving) : "—" }}</td>
        <td>{{ c.advice ?? "" }}</td>
      </tr>
    </tbody>
  </table>
</template>
