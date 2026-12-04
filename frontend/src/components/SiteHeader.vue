<script setup>
import BrandMark from "./BrandMark.vue";
defineEmits(["try"]);
const REPO = "https://github.com/AchalStark/data-veil";
</script>

<template>
  <header class="site-nav">
    <div class="container nav-inner">
      <a class="brand" href="#top" aria-label="DataVeil home">
        <BrandMark />
        <span>DataVeil</span>
      </a>
      <nav class="nav-links" aria-label="Site">
        <a href="#demo">Demo</a>
        <a href="#features">Features</a>
        <a href="#how">How it works</a>
        <a href="#security">Security</a>
      </nav>
      <div class="nav-cta">
        <a class="btn ghost" :href="REPO" target="_blank" rel="noopener">GitHub</a>
        <button type="button" class="primary" @click="$emit('try')">Try the demo</button>
      </div>
    </div>
  </header>

  <section id="top" class="hero">
    <div class="container hero-grid">
      <div>
        <p class="eyebrow-pill"><span class="dot on" aria-hidden="true"></span> Zero-trust personal finance</p>
        <h1>See where your money goes.<br /><span class="grad">Keep your statement to yourself.</span></h1>
        <p class="lede">
          DataVeil analyses your bank statement inside your browser. Only a handful of anonymous percentages ever reach
          the server — never your transactions, merchants, amounts or account details.
        </p>
        <div class="hero-cta">
          <button type="button" class="primary lg" @click="$emit('try')">Try it with sample data</button>
          <a class="btn ghost lg" href="#how">How it works</a>
        </div>
        <dl class="stats">
          <div><dt>sent to the server</dt><dd>315 B</dd></div>
          <div><dt>instead of the full statement</dt><dd>19.9 KB</dd></div>
          <div><dt>identifiers shared</dt><dd>0</dd></div>
        </dl>
        <p class="fine">Measured on the sample statement.</p>
      </div>

      <div class="hero-card">
        <div class="hero-card-head">
          <span>Everything that leaves your device</span>
          <span class="badge SAFE">315 bytes</span>
        </div>
        <pre aria-label="Example payload">{
  "request_id": "fb2bce70-…",
  "schema_version": "2.0",
  "operation": "benchmark_compare",
  "consent": true,
  "data": {
    "period": "2026-11",
    "income_band": "50k-75k",
    "city_tier": "tier1",
    "txn_count_band": "50-100",
    "category_shares": {
      "groceries": 16, "food_delivery": 13,
      "transport": 12, "shopping": 15,
      "other": 44
    }
  }
}</pre>
        <ul class="checks">
          <li>No account numbers or emails</li>
          <li>No merchant names</li>
          <li>No rupee amounts</li>
        </ul>
      </div>
    </div>
  </section>
</template>
