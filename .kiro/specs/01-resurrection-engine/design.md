# Design: NECRO-OPS Resurrection Engine

- **Frontend (`apps/web`):** Displays legacy source, resurrected modern code, differential test pass/fail status, and a 1-click sample loader.
- **Engine (`apps/engine`):** Exposes `/resurrect` to parse legacy code, synthesize a modern equivalent, and execute property-based test assertions.
- **Fixtures (`fixtures/legacy-perl-billing`):** Contains an intentionally flawed legacy billing script to demonstrate edge-case detection live.
