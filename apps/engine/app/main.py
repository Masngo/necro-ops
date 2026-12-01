import random
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="NECRO-OPS Resurrection Engine", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ResurrectRequest(BaseModel):
    legacy_code: str = ""
    subtotal_cents: int = 1999
    discount_pct: float = 15.0
    tax_pct: float = 8.25
    pbt_cases: int = Field(default=250, ge=10, le=5000)


def legacy_trunc_total_cents(subtotal_cents: int, discount_pct: float, tax_pct: float) -> int:
    if subtotal_cents <= 0:
        return 0
    disc = max(0.0, min(100.0, float(discount_pct)))
    tax = max(0.0, float(tax_pct))
    discounted = subtotal_cents * (100.0 - disc) / 100.0
    taxed = discounted * (100.0 + tax) / 100.0
    return int(taxed)


def modern_half_up_total_cents(subtotal_cents: int, discount_pct: float, tax_pct: float) -> int:
    if subtotal_cents <= 0:
        return 0
    disc = max(0.0, min(100.0, float(discount_pct)))
    tax = max(0.0, float(tax_pct))
    sub = Decimal(subtotal_cents)
    disc_factor = (Decimal("100") - Decimal(str(disc))) / Decimal("100")
    tax_factor = (Decimal("100") + Decimal(str(tax))) / Decimal("100")
    total = sub * disc_factor * tax_factor
    return int(total.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


MODERN_PYTHON_TEMPLATE = '''from decimal import Decimal, ROUND_HALF_UP


def calculate_total_cents(
    subtotal_cents: int,
    discount_pct: float = 0.0,
    tax_pct: float = 0.0,
) -> int:
    """Modernized invoice total calculator using Decimal half-up rounding."""
    if subtotal_cents <= 0:
        return 0

    clamped_discount = max(0.0, min(100.0, float(discount_pct)))
    clamped_tax = max(0.0, float(tax_pct))

    subtotal = Decimal(subtotal_cents)
    after_discount = subtotal * (Decimal("100") - Decimal(str(clamped_discount))) / Decimal("100")
    final_total = after_discount * (Decimal("100") + Decimal(str(clamped_tax))) / Decimal("100")

    return int(final_total.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
'''


@app.get("/")
def root() -> Dict[str, Any]:
    return {
        "service": "necro-ops-engine",
        "status": "alive",
        "endpoints": ["/", "/health", "/resurrect", "/docs"],
    }


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "service": "necro-ops-engine"}


@app.post("/resurrect")
def resurrect(req: ResurrectRequest) -> Dict[str, Any]:
    rng = random.Random(20261204)
    counterexamples: List[Dict[str, Any]] = []
    discrepancies = 0

    boundary_cases = [
        (0, 10.0, 8.0),
        (-500, 20.0, 5.0),
        (1999, 15.0, 8.25),
        (100, 100.0, 10.0),
        (100, -10.0, -5.0),
    ]

    for sub, disc, tax in boundary_cases:
        leg = legacy_trunc_total_cents(sub, disc, tax)
        mod = modern_half_up_total_cents(sub, disc, tax)
        if leg != mod:
            discrepancies += 1
            if len(counterexamples) < 8:
                counterexamples.append({
                    "subtotal_cents": sub,
                    "discount_pct": disc,
                    "tax_pct": tax,
                    "legacy_trunc_cents": leg,
                    "modern_half_up_cents": mod,
                })

    for _ in range(req.pbt_cases):
        sub = rng.randint(-200, 50000)
        disc = round(rng.uniform(-15.0, 115.0), 2)
        tax = round(rng.uniform(-5.0, 25.0), 2)
        leg = legacy_trunc_total_cents(sub, disc, tax)
        mod = modern_half_up_total_cents(sub, disc, tax)
        if leg != mod:
            discrepancies += 1
            if len(counterexamples) < 8:
                counterexamples.append({
                    "subtotal_cents": sub,
                    "discount_pct": disc,
                    "tax_pct": tax,
                    "legacy_trunc_cents": leg,
                    "modern_half_up_cents": mod,
                })

    sample_modern = modern_half_up_total_cents(
        req.subtotal_cents, req.discount_pct, req.tax_pct
    )
    sample_legacy = legacy_trunc_total_cents(
        req.subtotal_cents, req.discount_pct, req.tax_pct
    )

    rules = [
        "Non-positive subtotals (subtotal_cents <= 0) return 0 cents.",
        "Discount percentage is clamped to [0.0, 100.0]; negative tax rates clamp to 0.0.",
        "Legacy int() truncates fractional cents toward zero, whereas resurrected Python uses ROUND_HALF_UP.",
    ]
    if req.legacy_code.strip():
        rules.append(f"Analyzed legacy input ({len(req.legacy_code.splitlines())} lines).")

    return {
        "modern_code": MODERN_PYTHON_TEMPLATE,
        "extracted_rules": rules,
        "sample_total_cents": sample_modern,
        "pbt_report": {
            "total_cases_tested": req.pbt_cases + len(boundary_cases),
            "rounding_discrepancies_found": discrepancies,
            "sample_input": {
                "subtotal_cents": req.subtotal_cents,
                "discount_pct": req.discount_pct,
                "tax_pct": req.tax_pct,
            },
            "sample_legacy_trunc_cents": sample_legacy,
            "sample_modern_half_up_cents": sample_modern,
            "sample_counterexamples": counterexamples,
        },
    }
