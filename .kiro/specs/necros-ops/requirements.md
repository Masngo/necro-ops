# Requirements — Necros Ops

## 1. Incident & Legacy System Triage
- **User Story:** As an operator, I want to paste raw logs or a legacy service summary and select severity so Necros Ops can isolate root causes and recovery steps.
- **Acceptance Criteria:** Accepts incident notes, severity level, and service name, returning structured diagnosis, immediate containment steps, and a verification checklist.

## 2. Safe Fallback & Deterministic Schema
- **User Story:** As an operator running locally without external keys, I want a reliable fallback response so the console always demonstrates end-to-end triage.
- **Acceptance Criteria:** `/api/triage` returns a valid `TriageReport` payload even when `OPENAI_API_KEY` is unset.
