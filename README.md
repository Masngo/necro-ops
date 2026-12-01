# NECRO-OPS

Legacy code resurrection and behavioral parity workspace built for **Kiroween 2026** (**Resurrection** category).

## What It Does
- **Loads legacy code fixtures** (such as `fixtures/legacy-perl-billing/invoice.pl`) or custom pasted snippets in the web UI.
- **Resurrects modern Python logic** with explicit business rules and `Decimal` half-up cent rounding.
- **Runs property-based parity checks** comparing legacy integer truncation against modern rounding across boundary and randomized inputs, surfacing concrete counterexamples.
- **Preserves Kiro artifacts** in `.kiro/` (`specs/`, `steering/`, `hooks/`) alongside an `MIT` `LICENSE`.

## Repository Layout
- `apps/engine/` — FastAPI backend (`/health`, `/resurrect`)
- `apps/web/` — Browser UI (`index.html`)
- `fixtures/legacy-perl-billing/invoice.pl` — Legacy Perl billing sample
- `.kiro/` — Kiro specs, steering rules, and hooks
- `LICENSE` — MIT License

## Run Locally

### 1. Start the FastAPI Backend (Port `8000`)
```bash
cd apps/engine
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
cd apps/web
python -m http.server 3000
Open http://localhost:3000 in your browser and click ⚡ Resurrect & Run PBT or Summon Sample Corpse (Perl Billing).
