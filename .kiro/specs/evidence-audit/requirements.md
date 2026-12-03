# Evidence Audit Engine requirements

## Users and decisions

- A benchmark maintainer needs to know whether the available per-case records support a published score.
- A research or data engineer needs to find which pages of an extracted document should be checked before using its text for search or citations.

## R1. Shared evidence reconciliation

Given a nonempty inventory of unique keys and observations carrying those keys, return a record for every inventory key. Classify each key as missing, ambiguous (multiple observations), or uniquely observed. Preserve source references. Report observations outside the inventory without adding them to the denominator. Let the application evaluate the content of each unique observation. Never pick one of multiple records silently. Report ordering must be stable under observation permutation for equivalent observations with stable references.

## R2. ScoreTrace

Accept two JSON inputs. The manifest specifies unique case IDs and one claimed integer resolved count. The evidence file supplies case IDs and binary outcomes. Validate both inputs and reject impossible claims. Report the number of uniquely evidenced cases, a lower and upper bound over the fixed manifest denominator, and a claim decision.

For N expected cases, P uniquely evidenced passes and F uniquely evidenced failures, report the inclusive possible count range [P, N-F]. A claim outside that range is contradicted. A matching claim with complete evidence is supported. A claim in range with incomplete evidence is undetermined. Duplicates have ambiguous evidence, even when their outcomes agree. The report must expose missing, ambiguous, and unexpected IDs. The original sample has 10 expected, 6 passes, 2 fails, 2 missing, and a claim of 9. A complete evidence variant resolves both missing cases.

## R3. TextTrace

Accept a PDF and a JSON file of numbered page text from an extraction pipeline. Read the PDF text layer locally using PDF.js. Use physical page numbers starting at 1. Compare the normalized draft text for every readable PDF page using Unicode NFC and collapsed whitespace. Keep case, numbers, and punctuation meaningful. Show missing draft pages, unexpected draft pages, ambiguous draft pages, and PDF pages for which comparable text is unavailable. Show the first meaningful difference and display the corresponding PDF page for visual inspection. A text agreement is scoped to the compared text layer. Document that reading order can affect results and image-only pages require an external OCR workflow.

## R4. Product and submission acceptance

The apps have separate folders, URLs, and interaction flows. Each opens without credentials and accepts user-provided evidence as well as one runnable example. Each gives a human-readable decision and exports a versioned machine-readable report. PDF files and evidence stay in the browser. The production output runs under a GitHub Pages repository subpath. The new public GitHub repository includes the license, tracked .kiro material, asset instructions, and exact local run commands. Submission and demo material is in English.
