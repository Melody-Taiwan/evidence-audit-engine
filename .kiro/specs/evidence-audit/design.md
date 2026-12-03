# Evidence Audit Engine design

## Application boundaries

- apps/scoretrace owns JSON parsing, binary scoring, count bounds, claim decisions, and case-table UI.
- apps/texttrace owns PDF.js, PDF page rendering, text normalization, first difference, and page review UI.
- packages/evidence-core owns inventory reconciliation, stable status and issue reporting, and an export contract. It has no benchmark or PDF dependency. Keep the application entry points separate.
- Use TypeScript, Vite multi-page output, and fast-check. One Vite configuration should emit both apps. Bundle the PDF.js API and worker from the same package version. Use relative asset URLs so the same build works at a project subpath. Keep the static build self-contained.

## Small input contracts

Score manifest example: `{"caseIds":["case-01"],"claimedResolvedCount":1}`

Score evidence example: `[{"caseId":"case-01","outcome":"pass"}]`

Text draft example: `[{"page":1,"text":"The measured change was -0.35."}]`

Supply one explicit stable source reference per observation. JSON records can identify the record index for user navigation. Tests of permutation compare semantic results or take stable source references as part of the input. Validate keys before reconciliation. Count only manifest members. In TextTrace a PDF extraction error or page with no usable text yields an unverified page; a missing or ambiguous draft remains separately visible. Source references identify the provided files and page or case and should be useful without requiring a database.

## Spec properties

- P1 (R1). Reordering observations with stable references preserves reconciliation classifications and the canonical report. Outside-inventory observations do not change expected totals.
- P2 (R2). Starting with valid unique binary records for the same manifest, removing one known result cannot increase evidence coverage, raise the lower bound, or lower the upper bound.
- P3 (R2). An evidence duplicate never contributes two resolved cases or turns an unknown case into a verified case.
- P4 (R3). NFC and whitespace normalization is idempotent. A changed numeric sign remains significant.

Use generated cases and keep a real failing counterexample if one emerges. A local Kiro shell hook runs the type check and the test command when an agent turn finishes. Record whether the hook actually triggered.
