# Evidence Audit Engine

Two browser-based evidence audits built from one shared core for Kiroween 2026.

[Watch the 72-second project demo](https://youtu.be/cGZ4UyI_D6c).

| App | What to provide | What you get |
| --- | --- | --- |
| [ScoreTrace](https://melody-taiwan.github.io/evidence-audit-engine/apps/scoretrace/) | A manifest with the expected case IDs and claimed resolved count, plus the per-case pass/fail records | Evidence coverage, a possible score interval, a decision on the claim, and the cases to check |
| [TextTrace](https://melody-taiwan.github.io/evidence-audit-engine/apps/texttrace/) | A text-layer PDF and an extraction with text keyed by physical page number | A page review list, the first text difference, and a view of the original page |

Both apps have built-in examples and can download a versioned JSON report. Files selected on your device stay in the browser.

## Try the examples

- **ScoreTrace.** Load the incomplete example. Six cases passed, two failed, and two are missing from the records. A claim of 90% is outside the 60–80% interval. Load the complete example to see an exact resolved score of 80%.
- **TextTrace.** Load the example PDF and extraction. The original page reads `-0.35` and the draft reads `0.35`. Review page 1, open the next page to inspect the match, and export the report.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite and choose an app. Run `npm run check` to type-check, build the static site, and run tests. After building, run `npm run preview:subpath` and visit `http://localhost:4173/evidence-audit-engine/` to check the deployment layout. Run `npm run demo` to regenerate the original sample PDF.

## Reuse the skeleton

The separate entry points live in `apps/scoretrace` and `apps/texttrace`. To add an app, map your expected artifact to an inventory of keys, map incoming evidence to observations with source references, and call `reconcile` from `packages/evidence-core`. Define your domain decision in the new app, then produce a report with `buildReport`.

The core identifies missing, unique, ambiguous, and unexpected records. ScoreTrace uses that inventory to derive bounds over a fixed denominator. TextTrace uses it to decide which pages can be compared. The report preserves where to look for each observation.

## Kiro

Kiro CLI V3 implemented the reconciliation core and both app workflows from the tracked [spec](.kiro/specs/evidence-audit/requirements.md) and [steering](.kiro/steering/product.md). Kiro used property-based tests to check that evidence order preserves reconciliation, duplicate evidence stays ambiguous, and removing a known outcome cannot make the score interval narrower. Text normalization is also tested for idempotence and preservation of numeric signs. The checked-in Kiro `Stop` hook runs the type checker and tests when a Kiro turn finishes. We verified in Kiro CLI that the hook called both commands.

## Scope

ScoreTrace covers fixed-denominator binary scoring and the records you provide. TextTrace compares the PDF text layer using NFC and whitespace normalization. Reading order can affect the comparison. Image-only pages need an external OCR workflow.

The project and original examples were created for Kiroween 2026. The project is MIT-licensed. PDF.js, Vite, TypeScript, Vitest and fast-check are third-party dependencies with their own licenses.
