"""Attack tests: every way raw or identifying data could sneak in must fail with 422."""
import copy
import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def valid():
    return {
        "request_id": str(uuid.uuid4()),
        "schema_version": "2.0",
        "operation": "benchmark_compare",
        "consent": True,
        "data": {
            "period": "2026-11",
            "income_band": "50k-75k",
            "city_tier": "tier1",
            "txn_count_band": "50-100",
            "category_shares": {"groceries": 18, "food_delivery": 14, "rent": 33, "utilities": 6, "shopping": 17, "other": 12},
        },
    }


def test_health():
    assert client.get("/api/v1/health").json()["status"] == "healthy"


def test_valid_request_returns_comparisons():
    r = client.post("/api/v1/analyze", json=valid())
    assert r.status_code == 200, r.text
    body = r.json()
    top = body["comparisons"][0]
    assert top["category"] == "food_delivery" and top["flag"] == "high" and top["rule_id"] == "R07"
    assert "R07" in body["rules"]
    assert all(c["category"] != "other" for c in body["comparisons"])


def mutate(fn):
    p = valid()
    fn(p)
    return p


ATTACKS = {
    "account_number in data": lambda p: p["data"].__setitem__("account_number", "12345678901"),
    "extra top-level field": lambda p: p.__setitem__("transactions", []),
    "email as category key": lambda p: p["data"]["category_shares"].__setitem__("user@example.com", 0),
    "email in period": lambda p: p["data"].__setitem__("period", "user@example.com"),
    "free text income band": lambda p: p["data"].__setitem__("income_band", "68250"),
    "absolute amount as share": lambda p: p["data"]["category_shares"].__setitem__("groceries", 8200),
    "float share": lambda p: p["data"]["category_shares"].__setitem__("groceries", 18.5),
    "string share": lambda p: p["data"]["category_shares"].__setitem__("groceries", "18"),
    "shares sum to 140": lambda p: p["data"]["category_shares"].__setitem__("rent", 73),
    "consent false": lambda p: p.__setitem__("consent", False),
    "consent as 1": lambda p: p.__setitem__("consent", 1),
    "request_id not uuid": lambda p: p.__setitem__("request_id", "user@example.com"),
    "unknown operation": lambda p: p.__setitem__("operation", "upload_csv"),
    "empty shares": lambda p: p["data"].__setitem__("category_shares", {}),
    "bad month": lambda p: p["data"].__setitem__("period", "2026-13"),
}


@pytest.mark.parametrize("name", ATTACKS)
def test_attack_rejected(name):
    r = client.post("/api/v1/analyze", json=mutate(ATTACKS[name]))
    assert r.status_code == 422, f"{name}: {r.status_code} {r.text}"
    # The rejected input must not be echoed back.
    assert "user@example.com" not in r.text and "12345678901" not in r.text


def test_oversized_body_rejected():
    p = valid()
    p["padding"] = "x" * 5000
    r = client.post("/api/v1/analyze", json=p)
    assert r.status_code == 413


def test_no_csv_endpoint():
    for path in ["/api/v1/upload", "/api/v1/transactions", "/api/v1/csv"]:
        assert client.post(path, content=b"date,amount\n").status_code in (404, 405)


def test_snapshot_has_no_income_dimension():
    s = client.get("/api/v1/benchmarks/snapshot").json()
    assert set(s["medians"]) == {"tier1", "tier2", "tier3", "unknown"}
    assert s["medians"]["tier1"]["food_delivery"] == 6
