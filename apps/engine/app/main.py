import random
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="NECRO-OPS Resurrection Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ResurrectRequest(BaseModel):
    legacy_code: str
    sample_name: str = "legacy-perl-billing/invoice.pl"


def legacy_perl_calculate(subtotal_cents: int, discount_pct: int) -> int:
    """Simulates the legacy Perl integer-truncated discount logic."""
    if subtotal_cents <= 0:
        return 0
    clamped_discount = max(0, min(50, discount_pct))
    discount_cents = (subtotal_cents * clamped_discount) // 100
    return subtotal_cents - discount_cents


def resurrected_modern_calculate(subtotal_cents: int, discount_pct: int) -> int:
    """Modernized half-up rounded calculation preserving non-negative bounds."""
    if subtotal_cents <= 0:
        return 0
    clamped_discount = max(0, min(50, discount_pct))
    discount_cents = (subtotal_cents * clamped_discount + 50) // 100
    return max(0, subtotal_cents - discount_cents)


def run_property_based_tests(trials: int = 200) -> dict:
    """Runs randomized property-based checks across edge-case inputs."""
    rng = random.Random(20261201)
    mismatches = []
    non_negative_ok = True

    edge_cases = [
        (0, 0),
        (1, 15),
        (1999, 15),
        (10000, 50),
        (10000, 80),
        (-500, 10),
    ]

    test_pairs = edge_cases + [
        (rng.randint(-100, 50000), rng.randint(-10, 90)) for _ in range(trials)
    ]

    for subtotal, discount in test_pairs:
        legacy_val = legacy_perl_calculate(subtotal, discount)
        modern_val = resurrected_modern_calculate(subtotal, discount)

        if modern_val < 0:
            non_negative_ok = False

        if legacy_val != modern_val and len(mismatches) < 5:
            mismatches.append(
                {
                    "subtotal_cents": subtotal,
                    "discount_pct": discount,
                    "legacy_output_cents": legacy_val,
                    "modern_output_cents": modern_val,
                    "delta_cents": modern_val - legacy_val,
                }
            )

    return {
        "total_cases_tested": len(test_pairs),
        "non_negative_invariant_passed": non_negative_ok,
        "rounding_discrepancies_found": len(mismatches),
        "sample_counterexamples": mismatches,
    }


@app.get("/health")
def health():
    return {"status": "alive", "service": "necro-ops-engine"}


@app.post("/resurrect")
def resurrect(payload: ResurrectRequest):
    modern_code = '''def calculate_total_cents(subtotal_cents: int, discount_pct: int) -> int:
    """Resurrected billing calculator using explicit half-up cent rounding."""
    if subtotal_cents <= 0:
        return 0
    bounded_discount = max(0, min(50, discount_pct))
    discount_cents = (subtotal_cents * bounded_discount + 50) // 100
    return max(0, subtotal_cents - discount_cents)
'''

    extracted_rules = [
        "Non-positive subtotals return 0 cents.",
        "Discount percentage is clamped between 0% and 50%.",
        "Legacy code truncated fractional cents via integer division; resurrected code uses half-up rounding.",
    ]

    pbt_report = run_property_based_tests()

    return {
        "sample_name": payload.sample_name,
        "extracted_rules": extracted_rules,
        "modern_code": modern_code,
        "pbt_report": pbt_report,
    }
