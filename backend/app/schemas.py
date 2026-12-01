"""Request/response models. The allowlist lives here; anything else is a 422.

Must stay in sync with frontend/src/services/categories.js and payloadGuard.js.
"""
from typing import Annotated, Literal

from pydantic import UUID4, BaseModel, ConfigDict, Field, Strict as StrictType, StringConstraints, model_validator

Category = Literal[
    "groceries", "food_delivery", "dining", "utilities", "rent", "transport",
    "shopping", "entertainment", "health", "education", "emi", "transfers", "other",
]
IncomeBand = Literal["unknown", "<25k", "25k-50k", "50k-75k", "75k-100k", "100k-150k", "150k+"]
CityTier = Literal["tier1", "tier2", "tier3", "unknown"]
TxnCountBand = Literal["unknown", "5-20", "20-50", "50-100", "100-250", "250+"]
Flag = Literal["high", "typical", "low"]

# strict=True: rejects floats like 14.5, strings like "14", and booleans.
Share = Annotated[int, Field(ge=0, le=100, strict=True)]
Period = Annotated[str, StringConstraints(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class BenchmarkData(Strict):
    period: Period
    income_band: IncomeBand
    city_tier: CityTier
    txn_count_band: TxnCountBand
    # Keys are validated against Category: an email or account number as a key is rejected.
    category_shares: Annotated[dict[Category, Share], Field(min_length=1, max_length=13)]

    @model_validator(mode="after")
    def shares_sum_to_100(self):
        total = sum(self.category_shares.values())
        if not 98 <= total <= 102:
            raise ValueError(f"category_shares must sum to ~100, got {total}")
        return self


class AnalyzeRequest(Strict):
    request_id: UUID4
    schema_version: Literal["2.0"]
    operation: Literal["benchmark_compare"]
    consent: Annotated[bool, StrictType()]  # strict: 1 or "true" are refused
    data: BenchmarkData

    @model_validator(mode="after")
    def consent_given(self):
        if self.consent is not True:
            raise ValueError("consent is required for remote analysis")
        return self


class Comparison(Strict):
    category: Category
    your_share: int
    band_median: int
    delta: int
    flag: Flag
    rule_id: str | None


class AnalyzeResponse(Strict):
    request_id: UUID4
    benchmark_version: str
    comparisons: list[Comparison]
    rules: dict[str, str]
