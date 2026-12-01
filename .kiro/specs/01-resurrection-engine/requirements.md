# Requirements: NECRO-OPS Resurrection Engine

1. **Legacy Ingestion:** WHEN a user selects a dead legacy sample (e.g., `fixtures/legacy-perl-billing`) or pastes legacy source code, THE system SHALL parse its logic and extract inputs, outputs, and edge cases.
2. **Modern Translation:** WHEN translation runs, THE system SHALL generate clean, typed modern code alongside a plain-English summary of resurrected business rules.
3. **Property-Based Parity Check:** WHEN modern code is generated, THE verification suite SHALL run randomized property-based tests comparing legacy and modern outputs and report any discrepancies.
