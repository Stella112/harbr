# Open questions

Facts that disagree with the build prompt, failed spikes (with exact errors), and decisions waiting on Maris.

## Q1 — `qorechain-pqc` is not an npm package (2026-11-30) · RESOLVED (pending S1)
- Prompt §4/§7 says "qorechain-pqc for ML-DSA (confirm the package name in S1)".
- `npm view qorechain-pqc` → `npm error 404 Not Found - GET https://registry.npmjs.org/qorechain-pqc - Not found`
- `npm view @qorechain/pqc` → 0.2.3, repository `git+https://github.com/qorechain/qorechain-pqc.git` (directory `js`). It is also a direct dependency of `@qorechain/qoreseal` 0.1.0.
- Action: use `@qorechain/pqc@0.2.3`. Confirmed or refuted by S1.
