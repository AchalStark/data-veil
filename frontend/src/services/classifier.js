// Sensitive-field classifier. Runs only in the browser.
// Two signals per column: the header name, and patterns in a sample of values.
// The stricter of the two wins. Unknown columns are never assumed safe.

export const LEVELS = ["SAFE", "CONTEXTUAL", "SENSITIVE", "HIGH", "CRITICAL"];
const rank = (level) => LEVELS.indexOf(level);
const stricter = (a, b) => (rank(a) >= rank(b) ? a : b);

function luhnValid(digits) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

// Order matters: more specific detectors first.
// `find` searches inside longer text (used by payloadGuard); `full` matches a whole cell.
export const DETECTORS = [
  { type: "email", level: "HIGH", find: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i },
  { type: "pan", level: "CRITICAL", find: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/ },
  { type: "ifsc", level: "HIGH", find: /\b[A-Z]{4}0[A-Z0-9]{6}\b/ },
  {
    type: "card_number", level: "CRITICAL",
    find: /\b(?:\d[ -]?){13,19}\b/,
    check: (m) => { const d = m.replace(/\D/g, ""); return d.length >= 13 && d.length <= 19 && luhnValid(d); },
  },
  {
    type: "aadhaar", level: "CRITICAL",
    find: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/,
  },
  { type: "phone", level: "HIGH", find: /(?:\+91[ -]?|\b0)?\b[6-9]\d{9}\b/ },
  { type: "account_number", level: "CRITICAL", find: /\b\d{9,18}\b/ },
];

const HEADER_HINTS = [
  [/acc(ount)?[_ ]?(no|num|number)?$|^a\/c|iban/i, "CRITICAL", "account identifier"],
  [/card|pan$|^pan[_ ]|aadh?aar|ssn|passport/i, "CRITICAL", "government or card identifier"],
  [/e-?mail/i, "HIGH", "email"],
  [/phone|mobile|contact/i, "HIGH", "phone"],
  [/^name$|full[_ ]?name|customer|holder/i, "HIGH", "personal name"],
  [/address|street|pin[_ ]?code|zip/i, "HIGH", "address"],
  [/ifsc|branch/i, "HIGH", "bank branch"],
  [/desc|narration|remark|particular|merchant|payee|memo/i, "SENSITIVE", "free text that can reveal merchants and people"],
  [/balance/i, "SENSITIVE", "account balance"],
  [/amount|amt|debit|credit|value/i, "CONTEXTUAL", "money amount; fine only once aggregated"],
  [/date|time/i, "CONTEXTUAL", "timestamp; fine only once bucketed to a month"],
  [/^type$|^dr\/cr$|direction/i, "SAFE", "debit/credit flag"],
  [/category/i, "SAFE", "derived category"],
];

/** Returns every sensitive pattern found anywhere in a string. */
export function scanText(text) {
  const s = String(text ?? "");
  const hits = [];
  for (const det of DETECTORS) {
    const re = new RegExp(det.find.source, det.find.flags.includes("g") ? det.find.flags : det.find.flags + "g");
    for (const m of s.matchAll(re)) {
      if (det.check && !det.check(m[0])) continue;
      hits.push({ type: det.type, level: det.level, match: m[0] });
      break;
    }
  }
  return hits;
}

function detectValueType(value) {
  const v = String(value ?? "").trim();
  if (!v) return null;
  for (const det of DETECTORS) {
    const full = new RegExp(`^(?:${det.find.source})$`, det.find.flags);
    if (full.test(v) && (!det.check || det.check(v))) return det;
  }
  return null;
}

/**
 * Classify one column.
 * @param {string} name   column header
 * @param {Array}  values all values in the column (a sample of 50 is used)
 */
export function classifyColumn(name, values) {
  const sample = values.filter((v) => v !== "" && v != null).slice(0, 50);

  let headerLevel = null;
  let headerReason = null;
  for (const [re, level, why] of HEADER_HINTS) {
    if (re.test(name)) { headerLevel = level; headerReason = why; break; }
  }

  const counts = {};
  for (const v of sample) {
    const det = detectValueType(v);
    if (det) counts[det.type] = (counts[det.type] || 0) + 1;
  }
  let valueDet = null;
  let ratio = 0;
  for (const det of DETECTORS) {
    const r = sample.length ? (counts[det.type] || 0) / sample.length : 0;
    if (r > ratio) { ratio = r; valueDet = det; }
  }
  const valueLevel = valueDet && ratio >= 0.6 ? valueDet.level : null;

  let level;
  let reason;
  let confidence;
  if (valueLevel && headerLevel) {
    level = stricter(valueLevel, headerLevel);
    reason = `header suggests ${headerReason}; ${Math.round(ratio * 100)}% of values look like ${valueDet.type}`;
    confidence = Math.max(ratio, 0.8);
  } else if (valueLevel) {
    level = valueLevel;
    reason = `${Math.round(ratio * 100)}% of values look like ${valueDet.type}`;
    confidence = ratio;
  } else if (headerLevel) {
    level = headerLevel;
    reason = `header suggests ${headerReason}`;
    confidence = 0.7;
  } else {
    level = "SENSITIVE";
    reason = "unrecognized column; kept local until the user marks it safe";
    confidence = 0.5;
  }

  return {
    column: name,
    level,
    detectedAs: valueLevel ? valueDet.type : null,
    confidence: Math.round(confidence * 100) / 100, // rule-based estimate, not a probability
    reason,
    rawMayLeave: level === "SAFE",
  };
}

/** Classify every column of parsed CSV rows (array of objects). */
export function classifyDataset(rows) {
  if (!rows.length) return [];
  return Object.keys(rows[0]).map((col) => classifyColumn(col, rows.map((r) => r[col])));
}

/** User override: e.g. mark a column SAFE after review. Never lowers CRITICAL. */
export function applyOverride(classification, newLevel) {
  if (classification.level === "CRITICAL" && newLevel !== "CRITICAL") {
    return { ...classification, overrideRejected: true };
  }
  return { ...classification, level: newLevel, reason: `${classification.reason}; user set ${newLevel}`, rawMayLeave: newLevel === "SAFE" };
}
