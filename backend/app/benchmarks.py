"""SYNTHETIC benchmark data. Invented for the demo; say so in the README and the pitch.

The point it illustrates: the server holds knowledge the browser does not
(medians for similar households), so the remote call adds real value.
"""

BENCHMARK_VERSION = "synthetic-2026.11"

# Median share of monthly spending (%) for a mid-income, tier-1 household.
BASE = {
    "groceries": 16, "food_delivery": 6, "dining": 5, "utilities": 7, "rent": 30,
    "transport": 8, "shopping": 10, "entertainment": 3, "health": 4, "education": 4,
    "emi": 5, "transfers": 2,
}

# Multipliers by income band: richer households spend a smaller share on essentials.
ESSENTIALS = {"groceries", "utilities", "rent", "transport", "health"}
INCOME_ADJ = {
    "<25k": 1.20, "25k-50k": 1.10, "50k-75k": 1.00, "75k-100k": 0.92,
    "100k-150k": 0.85, "150k+": 0.78, "unknown": 1.00,
}
# Rent and transport differ most by city tier.
TIER_ADJ = {
    "tier1": {"rent": 1.00, "transport": 1.00, "food_delivery": 1.00},
    "tier2": {"rent": 0.75, "transport": 0.90, "food_delivery": 0.80},
    "tier3": {"rent": 0.55, "transport": 0.85, "food_delivery": 0.55},
    "unknown": {},
}

RULES = {
    "R01": "Groceries are well above similar households. A weekly list and one bulk order a month usually help.",
    "R02": "Utilities are high for your band. Check for an old AC or geyser, and compare broadband plans.",
    "R03": "Rent takes a larger share than usual for your band and city tier.",
    "R04": "Transport is high. A metro or bus pass often beats daily cabs.",
    "R05": "Shopping is well above similar households. Try a 48-hour wait before non-essential orders.",
    "R06": "Dining out is high. Setting a monthly limit keeps it in check.",
    "R07": "Food delivery is well above similar households. Cooking two more meals a week usually closes most of the gap.",
    "R08": "Entertainment subscriptions add up. Check for overlapping services.",
    "R09": "EMIs take a large share. Avoid new credit until this falls.",
    "R10": "Health spending is high. Check whether insurance covers some of it.",
    "R11": "Education spending is above typical; often planned and fine.",
    "R12": "Transfers are high. Make sure recurring transfers are intended.",
}
RULE_FOR = {
    "groceries": "R01", "utilities": "R02", "rent": "R03", "transport": "R04", "shopping": "R05",
    "dining": "R06", "food_delivery": "R07", "entertainment": "R08", "emi": "R09", "health": "R10",
    "education": "R11", "transfers": "R12",
}


def median_for(category: str, income_band: str, city_tier: str) -> int:
    m = BASE[category]
    if category in ESSENTIALS:
        m *= INCOME_ADJ.get(income_band, 1.0)
    else:
        m /= INCOME_ADJ.get(income_band, 1.0)
    m *= TIER_ADJ.get(city_tier, {}).get(category, 1.0)
    return max(1, round(m))


def flag_for(your_share: int, median: int) -> str:
    margin = max(3, int(median * 0.5 + 0.5))  # same rounding as JS Math.round
    delta = your_share - median
    if delta >= margin:
        return "high"
    if delta <= -margin:
        return "low"
    return "typical"


def compare(shares: dict[str, int], income_band: str, city_tier: str) -> list[dict]:
    out = []
    for category, your_share in shares.items():
        if category == "other":
            continue
        median = median_for(category, income_band, city_tier)
        flag = flag_for(your_share, median)
        out.append({
            "category": category,
            "your_share": your_share,
            "band_median": median,
            "delta": your_share - median,
            "flag": flag,
            "rule_id": RULE_FOR[category] if flag == "high" else None,
        })
    # Biggest overspend first.
    return sorted(out, key=lambda c: c["delta"], reverse=True)


def snapshot() -> dict:
    """Coarse version for offline use: by city tier only, income band ignored."""
    return {
        "version": BENCHMARK_VERSION + "-snapshot",
        "medians": {tier: {c: median_for(c, "unknown", tier) for c in BASE} for tier in TIER_ADJ},
        "rule_ids": RULE_FOR,
        "rules": RULES,
    }
