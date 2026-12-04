<script setup>
import BrandMark from "./BrandMark.vue";
defineEmits(["try"]);
const REPO = "https://github.com/AchalStark/data-veil";

// Icons are inline SVG paths (24x24, stroke) so the page makes no third-party requests.
const FEATURES = [
  { title: "Runs in your browser", text: "Parsing, classification and aggregation happen in a Web Worker on your device. The CSV is never uploaded.", icon: "M4 5h16v11H4zM8 20h8M12 16v4" },
  { title: "Finds sensitive fields", text: "Every column is scanned for account and card numbers, PAN, Aadhaar, emails and phones, and labelled before anything else runs.", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" },
  { title: "Decides local vs remote", text: "A policy engine picks local, remote, hybrid, queue or block for each step, based on sensitivity, consent and connectivity.", icon: "M6 3v12M18 9v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" },
  { title: "Sends the minimum", text: "Only whole-percent category shares and coarse bands leave. Small categories are merged so no single purchase stands out.", icon: "M4 12h10M10 6l6 6-6 6M20 4v16" },
  { title: "Guarded at the edge", text: "Every request passes one payload guard. Anything that looks like an identifier is blocked before the network is touched.", icon: "M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3z" },
  { title: "Works offline", text: "Compare against a cached benchmark snapshot and queue the request. It sends itself when you are back online.", icon: "M3 9a13 13 0 0 1 18 0M6.5 12.5a8 8 0 0 1 11 0M10 16a3 3 0 0 1 4 0M12 19.5h.01M3 3l18 18" },
];

const STEPS = [
  { n: "1", title: "Load a statement", text: "Pick a CSV or use the sample. It is read by a Web Worker in this tab." },
  { n: "2", title: "Classify and aggregate", text: "Columns get a sensitivity label; spending is grouped into categories locally." },
  { n: "3", title: "Send shares only", text: "With your consent, about 300 bytes of percentages and bands go to the server." },
  { n: "4", title: "Rebuild locally", text: "The server returns flags. Your browser adds merchant names and rupee savings back." },
];
</script>

<template>
  <section id="features" class="section">
    <div class="container">
      <p class="eyebrow">Features</p>
      <h2 class="section-title">Private by architecture, not by promise</h2>
      <p class="section-lede">The server is built so it cannot receive your statement — every endpoint rejects anything that is not an aggregate.</p>
      <div class="feature-grid">
        <article v-for="f in FEATURES" :key="f.title" class="feature">
          <span class="icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="f.icon" /></svg>
          </span>
          <h3>{{ f.title }}</h3>
          <p>{{ f.text }}</p>
        </article>
      </div>
    </div>
  </section>

  <section id="how" class="section alt">
    <div class="container">
      <p class="eyebrow">How it works</p>
      <h2 class="section-title">Four steps, one tiny request</h2>
      <ol class="steps">
        <li v-for="s in STEPS" :key="s.n">
          <span class="step-n" aria-hidden="true">{{ s.n }}</span>
          <h3>{{ s.title }}</h3>
          <p>{{ s.text }}</p>
        </li>
      </ol>
    </div>
  </section>

  <section id="security" class="section">
    <div class="container split">
      <div>
        <p class="eyebrow">Security</p>
        <h2 class="section-title">What the server can and cannot see</h2>
        <p class="section-lede">We would rather show you the limits than hide them.</p>
      </div>
      <div class="ledger">
        <div class="ledger-col">
          <h3><span class="badge SAFE">Shared</span></h3>
          <ul class="checks">
            <li>Category shares as whole percents</li>
            <li>Income band and transaction-count band</li>
            <li>City tier (not the city)</li>
            <li>Month of the statement</li>
          </ul>
        </div>
        <div class="ledger-col">
          <h3><span class="badge HIGH">Never shared</span></h3>
          <ul class="crosses">
            <li>Transactions, amounts or balances</li>
            <li>Merchant names or descriptions</li>
            <li>Account numbers, emails, phones</li>
            <li>The CSV file itself</li>
          </ul>
        </div>
        <p class="fine ledger-note">
          Honest limits: benchmark medians are synthetic for this prototype, category rules are keyword-based, and the
          month and bands are still coarse signals about you.
        </p>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="container">
      <div class="cta-band">
        <div>
          <h2>See it for yourself in under a minute</h2>
          <p>Load the sample statement and watch exactly what leaves your browser.</p>
        </div>
        <button type="button" class="primary lg" @click="$emit('try')">Try the demo</button>
      </div>
    </div>
  </section>

  <footer class="site-footer">
    <div class="container footer-inner">
      <span class="brand small">
        <BrandMark />
        DataVeil
      </span>
      <p class="fine">Hackathon prototype for SNH'26 (SNH-WD-03) · benchmarks are synthetic</p>
      <a :href="REPO" target="_blank" rel="noopener">Source on GitHub</a>
    </div>
  </footer>
</template>
