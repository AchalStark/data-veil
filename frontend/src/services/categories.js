// Shared vocabulary. Must stay in sync with backend/app/schemas.py.

export const CATEGORIES = [
  "groceries", "food_delivery", "dining", "utilities", "rent", "transport",
  "shopping", "entertainment", "health", "education", "emi", "transfers", "other",
];

export const INCOME_BANDS = [
  { label: "<25k", max: 25000 },
  { label: "25k-50k", max: 50000 },
  { label: "50k-75k", max: 75000 },
  { label: "75k-100k", max: 100000 },
  { label: "100k-150k", max: 150000 },
  { label: "150k+", max: Infinity },
];

export const TXN_COUNT_BANDS = [
  { label: "5-20", max: 20 },
  { label: "20-50", max: 50 },
  { label: "50-100", max: 100 },
  { label: "100-250", max: 250 },
  { label: "250+", max: Infinity },
];

// City -> tier. The city name never leaves the browser; only the tier does.
const CITY_TIERS = {
  tier1: ["mumbai", "delhi", "new delhi", "bengaluru", "bangalore", "chennai", "hyderabad", "kolkata", "pune", "ahmedabad"],
  tier2: ["jaipur", "lucknow", "kochi", "indore", "nagpur", "coimbatore", "chandigarh", "bhopal", "surat", "vadodara", "visakhapatnam", "mysuru", "mysore"],
};

export function cityToTier(city) {
  const c = String(city || "").trim().toLowerCase();
  if (!c) return "unknown";
  if (CITY_TIERS.tier1.includes(c)) return "tier1";
  if (CITY_TIERS.tier2.includes(c)) return "tier2";
  return "tier3";
}

// First match wins. Extend freely; this runs only in the browser.
const MERCHANT_RULES = [
  [/swiggy|zomato|eatsure|dunzo daily/i, "food_delivery"],
  [/bigbasket|blinkit|zepto|dmart|grocery|kirana|reliance fresh|more supermarket/i, "groceries"],
  [/restaurant|cafe|starbucks|mcdonald|domino|pizza|kfc|barbeque/i, "dining"],
  [/electricity|bescom|tata power|adani elec|water bill|gas bill|indane|airtel|jio|vodafone|vi postpaid|broadband|act fibernet/i, "utilities"],
  [/rent|landlord|nobroker|housing society|maintenance/i, "rent"],
  [/uber|ola|rapido|metro|irctc|petrol|fuel|hpcl|bpcl|indian oil|fastag/i, "transport"],
  [/amazon|flipkart|myntra|ajio|nykaa|meesho|croma|decathlon/i, "shopping"],
  [/netflix|prime video|hotstar|spotify|bookmyshow|pvr|inox|steam/i, "entertainment"],
  [/pharmacy|apollo|medplus|1mg|pharmeasy|hospital|clinic|diagnostic/i, "health"],
  [/school|college|tuition|udemy|coursera|byju|unacademy|fees/i, "education"],
  [/emi|loan|bajaj fin|home credit|credit card bill/i, "emi"],
  [/upi to|imps|neft to|transfer to|self transfer/i, "transfers"],
];

export function categorize(description) {
  const d = String(description || "");
  for (const [re, cat] of MERCHANT_RULES) if (re.test(d)) return cat;
  return "other";
}

const SALARY_RE = /salary|payroll|sal cr|\bsal\b/i;

export function isSalaryCredit(record) {
  return record.type === "credit" && SALARY_RE.test(record.description || "");
}

export function bandFor(value, bands) {
  if (value == null || Number.isNaN(value)) return "unknown";
  return bands.find((b) => value < b.max).label;
}
