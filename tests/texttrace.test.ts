import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { analyzePages, firstDifference, normalizeText, parseDraft, toReport } from '../apps/texttrace/text';

describe('P4 normalization', () => {
  it('is idempotent', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary' }), (s) => normalizeText(normalizeText(s)) === normalizeText(s)));
  });
  it('treats NFC/NFD and whitespace variants as equal', () => {
    expect(normalizeText('Cafe\u0301  \n\t latte')).toBe(normalizeText('Caf\u00e9 latte'));
  });
  it('keeps a changed numeric sign significant', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 10 }), fc.integer({ min: 0, max: 9999 }), fc.string({ maxLength: 10 }), (pre, n, post) => {
        const neg = `${pre} -${n} ${post}`;
        const pos = `${pre} ${n} ${post}`;
        expect(normalizeText(neg)).not.toBe(normalizeText(pos));
        expect(firstDifference(neg, pos)).not.toBeNull();
      }),
    );
  });
  it('keeps case and punctuation significant', () => {
    expect(firstDifference('Total 5.', 'total 5.')).not.toBeNull();
    expect(firstDifference('Total 5.', 'Total 5')).not.toBeNull();
  });
});

describe('page analysis', () => {
  const draft = JSON.parse(readFileSync('apps/texttrace/demo/lantern-survey.draft.json', 'utf8'));
  const pdf = [
    { page: 1, text: 'Lantern Survey Notes The measured change was -0.35. Readings were taken at dawn.' },
    { page: 2, text: 'Appendix Sample size: 48 stations. All stations reported twice.' },
  ];
  it('demo extraction shows the dropped minus sign on page 1 first', () => {
    const a = analyzePages(pdf, parseDraft(draft));
    expect(a.rows.map((r) => r.state)).toEqual(['differs', 'match']);
    expect(a.firstReviewPage).toBe(1);
    expect(a.decision.headline).toMatch(/^Review page 1 first/);
    expect(a.rows[0]!.difference!.pdf).toContain('-0.35');
    expect(a.rows[0]!.difference!.draft).toContain('was 0.35');
  });
  it('reports missing, ambiguous, unexpected and unverified pages separately', () => {
    const p = [...pdf, { page: 3, text: 'x' }, { page: 4, text: null, error: 'bad' }, { page: 5, text: '   ' }];
    const d = [
      { page: 1, text: pdf[0]!.text }, { page: 1, text: pdf[0]!.text }, // ambiguous even though equal
      { page: 2, text: pdf[1]!.text },
      { page: 4, text: 'draft present' }, // PDF unverified, draft still visible
      { page: 9, text: 'extra' },
    ];
    const a = analyzePages(p, d);
    expect(a.rows.map((r) => r.state)).toEqual(['draft-ambiguous', 'match', 'draft-missing', 'unverified', 'unverified']);
    expect(a.rows[3]!.draftStatus).toBe('unique');
    expect(a.unexpectedDraftPages.map((u) => u.page)).toEqual([9]);
    expect(toReport(a, { pdf: 'a', draft: 'b' }).findings[0]!.subject).toBe('page 1');
  });
  it('reports no differences only when everything matches', () => {
    expect(analyzePages(pdf, pdf).decision.status).toBe('no-differences-found');
  });
  it('rejects malformed drafts', () => {
    expect(() => parseDraft([{ page: 0, text: 'x' }])).toThrow(/record 1/);
    expect(() => parseDraft({})).toThrow();
  });
});

describe('demo PDF text layer (PDF.js legacy build in Node)', () => {
  it('extracts the expected text and the demo draft differs only by the minus sign', async () => {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(readFileSync('apps/texttrace/demo/lantern-survey.pdf')), verbosity: 0 });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const c = await (await doc.getPage(n)).getTextContent();
        pages.push({ page: n, text: c.items.map((i) => ('str' in i ? i.str : '')).join(' ') });
      }
      const a = analyzePages(pages, parseDraft(JSON.parse(readFileSync('apps/texttrace/demo/lantern-survey.draft.json', 'utf8'))));
      expect(a.rows.map((r) => r.state)).toEqual(['differs', 'match']);
    } finally {
      await task.destroy();
    }
  });
});
