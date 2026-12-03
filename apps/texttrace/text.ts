import { buildReport, EvidenceInputError, reconcile, type Decision, type Finding, type Report } from '../../packages/evidence-core';

export type DraftPage = { page: number; text: string };
export type PdfPage = { page: number; text: string | null; error?: string };

/** Unicode NFC, then collapse every whitespace run to one space. Case, digits, signs and punctuation are kept. */
export function normalizeText(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim();
}

export type FirstDifference = {
  /** 1-based position, in Unicode code points of the normalized text. */
  position: number;
  pdf: string;
  draft: string;
};

export function firstDifference(pdfText: string, draftText: string): FirstDifference | null {
  const a = Array.from(normalizeText(pdfText));
  const b = Array.from(normalizeText(draftText));
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  if (i === a.length && i === b.length) return null;
  const excerpt = (x: string[]) => {
    const from = Math.max(0, i - 15);
    return (from > 0 ? '…' : '') + x.slice(from, i + 15).join('') + (i + 15 < x.length ? '…' : '');
  };
  return { position: i + 1, pdf: excerpt(a), draft: excerpt(b) };
}

export type PageState = 'match' | 'differs' | 'draft-missing' | 'draft-ambiguous' | 'unverified';

export type PageRow = {
  page: number;
  state: PageState;
  /** Why comparable text is unavailable, when state is 'unverified'. */
  reason?: string;
  draftRefs: string[];
  /** Draft status is kept visible even when the PDF side is unverified. */
  draftStatus: 'missing' | 'ambiguous' | 'unique';
  difference?: FirstDifference;
};

export type TextAnalysis = {
  pageCount: number;
  rows: PageRow[];
  unexpectedDraftPages: { page: number; refs: string[] }[];
  counts: Record<PageState, number>;
  firstReviewPage: number | null;
  decision: Decision;
};

export function parseDraft(json: unknown): DraftPage[] {
  if (!Array.isArray(json)) throw new EvidenceInputError('Draft must be a JSON array of {"page","text"} records.');
  return json.map((r, i) => {
    const rec = r as { page?: unknown; text?: unknown } | null;
    if (!rec || typeof rec !== 'object') throw new EvidenceInputError(`Draft record ${i + 1} must be an object.`);
    if (typeof rec.page !== 'number' || !Number.isInteger(rec.page) || rec.page < 1) throw new EvidenceInputError(`Draft record ${i + 1}: "page" must be an integer of 1 or more.`);
    if (typeof rec.text !== 'string') throw new EvidenceInputError(`Draft record ${i + 1}: "text" must be a string.`);
    return { page: rec.page, text: rec.text };
  });
}

export function analyzePages(pdf: PdfPage[], draft: DraftPage[], draftName = 'draft.json'): TextAnalysis {
  const rec = reconcile(
    pdf.map((p) => String(p.page)),
    draft.map((d, i) => ({ key: String(d.page), ref: `${draftName}#record ${i + 1}`, value: d.text })),
  );
  const counts: Record<PageState, number> = { match: 0, differs: 0, 'draft-missing': 0, 'draft-ambiguous': 0, unverified: 0 };
  const rows: PageRow[] = pdf.map((p, idx) => {
    const r = rec.records[idx]!;
    const base = { page: p.page, draftRefs: r.refs, draftStatus: r.status === 'unique' ? 'unique' as const : r.status };
    const pdfText = p.text === null ? null : normalizeText(p.text);
    let row: PageRow;
    if (pdfText === null || pdfText === '') {
      row = { ...base, state: 'unverified', reason: p.error ? `PDF text could not be read: ${p.error}` : 'The PDF page has no text layer. An external OCR workflow is needed.' };
    } else if (r.status === 'missing') row = { ...base, state: 'draft-missing' };
    else if (r.status === 'ambiguous') row = { ...base, state: 'draft-ambiguous' };
    else {
      const diff = firstDifference(pdfText, r.observations[0]!.value);
      row = diff ? { ...base, state: 'differs', difference: diff } : { ...base, state: 'match' };
    }
    counts[row.state]++;
    return row;
  });
  const unexpectedDraftPages = rec.unexpected.map((u) => ({ page: Number(u.key), refs: u.refs })).sort((a, b) => a.page - b.page);
  const firstReview = rows.find((r) => r.state !== 'match') ?? null;
  const decision: Decision = firstReview
    ? { status: 'review-needed', headline: `Review page ${firstReview.page} first: ${describe(firstReview)}` }
    : unexpectedDraftPages.length
      ? { status: 'review-needed', headline: `All PDF pages match, but the draft has ${unexpectedDraftPages.length} page(s) the PDF does not.` }
      : { status: 'no-differences-found', headline: `No differences found in the compared text layer of ${pdf.length} page(s).` };
  return { pageCount: pdf.length, rows, unexpectedDraftPages, counts, firstReviewPage: firstReview?.page ?? null, decision };
}

export function describe(r: PageRow): string {
  switch (r.state) {
    case 'match': return 'text matches.';
    case 'differs': return `text differs at character ${r.difference!.position}.`;
    case 'draft-missing': return 'the draft has no text for this page.';
    case 'draft-ambiguous': return `the draft has ${r.draftRefs.length} records for this page, so it is unknown which applies.`;
    case 'unverified': return `unverified. ${r.reason}`;
  }
}

export function toReport(a: TextAnalysis, files: { pdf: string; draft: string }): Report {
  const findings: Finding[] = a.rows.filter((r) => r.state !== 'match').map((r) => ({
    kind: r.state, subject: `page ${r.page}`,
    message: describe(r) + (r.difference ? ` PDF: "${r.difference.pdf}" Draft: "${r.difference.draft}"` : ''),
    refs: r.draftRefs,
  }));
  for (const u of a.unexpectedDraftPages) findings.push({ kind: 'unexpected-draft-page', subject: `page ${u.page}`, message: `The draft has page ${u.page}, which is not in the PDF.`, refs: u.refs });
  return buildReport({
    tool: 'texttrace',
    decision: a.decision,
    findings,
    summary: {
      pdfPages: a.pageCount, matching: a.counts.match, differing: a.counts.differs, draftMissing: a.counts['draft-missing'],
      draftAmbiguous: a.counts['draft-ambiguous'], unverified: a.counts.unverified, unexpectedDraftPages: a.unexpectedDraftPages.length,
    },
    details: {
      inputs: files,
      scope: 'Compared text layer only. Reading order can affect results. Image-only pages need an external OCR workflow.',
      pages: a.rows.map((r) => ({ page: r.page, state: r.state, draftStatus: r.draftStatus, draftRefs: r.draftRefs, ...(r.difference ? { firstDifference: r.difference } : {}), ...(r.reason ? { reason: r.reason } : {}) })),
    },
  });
}
