# NECRO-OPS Steering Rules (Resurrection Category)

- **Category Focus:** Every feature must directly serve resurrecting dead or legacy codebases into clean, verified modern code with clear behavioral parity.
- **No Silent Mutations:** Never alter legacy business logic silently; surface every assumption, edge case, and differential test result in the UI.
- **Keep `.kiro/` Tracked:** All specs, steering documents, hooks, and agent definitions under `.kiro/` must remain committed in Git.
