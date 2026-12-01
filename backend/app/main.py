"""DataVeil API. Receives only minimized, allowlisted payloads.

There is deliberately no endpoint that accepts a CSV or a single transaction.
Request bodies are never logged; only request id, operation, status and size.
"""
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import get_args

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .benchmarks import BENCHMARK_VERSION, RULES, compare, snapshot
from .schemas import AnalyzeRequest, AnalyzeResponse, BenchmarkData, Category

MAX_BODY_BYTES = 4096
KNOWN_FIELDS = {"body", "data", *AnalyzeRequest.model_fields, *BenchmarkData.model_fields, *get_args(Category)}
DB_PATH = Path(os.getenv("DATAVEIL_DB", "dataveil.db"))
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

app = FastAPI(title="DataVeil API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN],  # exact origin, never "*"
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def _db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        """CREATE TABLE IF NOT EXISTS analysis_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id TEXT,
            operation TEXT NOT NULL,
            status TEXT NOT NULL,
            payload_size INTEGER NOT NULL,
            created_at TEXT NOT NULL
        )"""
    )
    return conn


def log_request(request_id: str | None, operation: str, status: str, size: int) -> None:
    with closing(_db()) as conn, conn:
        conn.execute(
            "INSERT INTO analysis_requests (request_id, operation, status, payload_size, created_at) VALUES (?,?,?,?,?)",
            (request_id, operation, status, size, datetime.now(timezone.utc).isoformat()),
        )


@app.middleware("http")
async def limit_body_size(request: Request, call_next):
    if request.method == "POST":
        body = await request.body()
        if len(body) > MAX_BODY_BYTES:
            log_request(None, request.url.path, "rejected_too_large", len(body))
            return JSONResponse(status_code=413, content={"detail": "payload too large for an aggregate request"})
        request.state.body_size = len(body)
    return await call_next(request)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    # Do NOT echo the rejected input back (FastAPI does by default): it may hold the very data we refuse.
    # Dict keys can carry data too (e.g. an email used as a category), so unknown path parts are redacted.
    errors = [
        {"loc": [p if isinstance(p, int) or p in KNOWN_FIELDS else "[redacted]" for p in e["loc"]],
         "msg": e["msg"], "type": e["type"]}
        for e in exc.errors()
    ]
    log_request(None, request.url.path, "rejected_invalid", getattr(request.state, "body_size", 0))
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/api/v1/health")
def health():
    return {"status": "healthy", "service": "DataVeil API", "version": app.version}


@app.get("/api/v1/benchmarks/snapshot")
def benchmarks_snapshot():
    """Coarse, public benchmarks (by city tier only) for offline use in the browser."""
    return snapshot()


@app.post("/api/v1/analyze", response_model=AnalyzeResponse)
def analyze(req: AnalyzeRequest, request: Request):
    d = req.data
    comparisons = compare(d.category_shares, d.income_band, d.city_tier)
    used_rules = {c["rule_id"]: RULES[c["rule_id"]] for c in comparisons if c["rule_id"]}
    log_request(str(req.request_id), req.operation, "success", getattr(request.state, "body_size", 0))
    return {
        "request_id": req.request_id,
        "benchmark_version": BENCHMARK_VERSION,
        "comparisons": comparisons,
        "rules": used_rules,
    }
