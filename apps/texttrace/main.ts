import { canonicalJson, EvidenceInputError } from '../../packages/evidence-core';
import { downloadText, h } from '../shared';
import { readPdfText, renderPdfPage } from './pdf';
import { analyzePages, describe, parseDraft, toReport, type TextAnalysis } from './text';
import samplePdfUrl from './demo/lantern-survey.pdf?url';
import sampleDraft from './demo/lantern-survey.draft.json?raw';

type Pdf = { name: string; read: () => Promise<Uint8Array> };
type Draft = { name: string; read: () => Promise<string> };
const state: { pdf?: Pdf; draft?: Draft } = {};
let latestRun = 0;

const app = document.getElementById('app')!;
const pdfInput = h('input', { type: 'file', accept: '.pdf,application/pdf', id: 'pdf-file' });
const draftInput = h('input', { type: 'file', accept: '.json,application/json', id: 'draft-file' });
const status = h('p', { id: 'load-status', role: 'status' });
const result = h('div', { id: 'result', 'aria-live': 'polite' });
const exampleBtn = h('button', { type: 'button', id: 'load-example' }, 'Load example PDF and extraction');

app.append(
  h('p', {}, 'Which pages of an extracted document should you check before using its text? Files are read in your browser and never uploaded.'),
  h('fieldset', {}, h('legend', {}, 'Your files'),
    h('p', {}, h('label', { for: 'pdf-file' }, 'PDF with a text layer '), pdfInput),
    h('p', {}, h('label', { for: 'draft-file' }, 'Extracted text JSON '), draftInput)),
  h('fieldset', {}, h('legend', {}, 'Example'), exampleBtn),
  status,
  result,
  h('details', {}, h('summary', {}, 'Input format and limits'),
    h('p', {}, 'Extracted text: ', h('code', {}, '[{"page":1,"text":"The measured change was -0.35."}]'), '. Pages are physical page numbers starting at 1.'),
    h('p', {}, 'Both sides are compared after Unicode NFC normalization and whitespace collapsing. Case, numbers, signs and punctuation matter.'),
    h('p', {}, 'Agreement covers the PDF text layer only. Reading order can change the result. Image-only pages are reported as unverified and need an external OCR workflow.')),
);

exampleBtn.addEventListener('click', () => {
  state.pdf = {
    name: 'lantern-survey.pdf',
    read: async () => {
      const response = await fetch(samplePdfUrl);
      if (!response.ok) throw new EvidenceInputError('The example PDF could not be loaded.');
      return new Uint8Array(await response.arrayBuffer());
    },
  };
  state.draft = { name: 'lantern-survey.draft.json', read: async () => sampleDraft };
  void run();
});
pdfInput.addEventListener('change', () => {
  const f = pdfInput.files?.[0];
  state.pdf = f ? { name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) } : undefined;
  void run();
});
draftInput.addEventListener('change', () => {
  const f = draftInput.files?.[0];
  state.draft = f ? { name: f.name, read: () => f.text() } : undefined;
  void run();
});

function fail(msg: string): void {
  status.className = 'error';
  status.textContent = msg;
}

async function run(): Promise<void> {
  const runId = ++latestRun;
  const { pdf, draft } = state;
  result.replaceChildren();
  status.className = '';
  if (!pdf || !draft) {
    status.textContent = `Loaded: ${[pdf && 'PDF', draft && 'extracted text'].filter(Boolean).join(' and ') || 'nothing yet'}. Choose both files, or load the example.`;
    return;
  }
  status.textContent = 'Reading the PDF text layer…';
  try {
    const [bytes, draftText] = await Promise.all([pdf.read(), draft.read()]);
    if (runId !== latestRun) return;
    let json: unknown;
    try { json = JSON.parse(draftText); } catch (e) { throw new EvidenceInputError(`${draft.name} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`); }
    const draftPages = parseDraft(json);
    const pdfRead = await readPdfText(bytes);
    if (runId !== latestRun) return;
    const analysis = analyzePages(pdfRead.pages, draftPages, draft.name);
    status.textContent = `Checked ${pdf.name} against ${draft.name}.`;
    await render(analysis, { pdf: pdf.name, draft: draft.name }, bytes);
  } catch (e) {
    if (runId !== latestRun) return;
    fail(`Input problem: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function render(a: TextAnalysis, files: { pdf: string; draft: string }, bytes: Uint8Array): Promise<void> {
  const cls = a.decision.status === 'no-differences-found' ? 'ok' : 'bad';
  const report = toReport(a, files);
  const exportBtn = h('button', { type: 'button', class: 'primary' }, 'Download report (JSON)');
  exportBtn.addEventListener('click', () => downloadText('texttrace-report.json', canonicalJson(report) + '\n'));

  const viewTitle = h('h3', { id: 'view-title' });
  const viewer = h('div');
  let selectedPage = 0;
  const show = async (page: number) => {
    const selection = ++selectedPage;
    viewTitle.textContent = `PDF page ${page}`;
    viewer.replaceChildren();
    const canvas = h('canvas', { id: 'page-canvas', role: 'img', 'aria-label': `Rendered PDF page ${page}` });
    try {
      await renderPdfPage(bytes, page, canvas);
      if (selection === selectedPage && viewer.isConnected) viewer.replaceChildren(canvas);
    } catch (e) {
      if (selection === selectedPage && viewer.isConnected) viewTitle.textContent = `PDF page ${page} could not be rendered: ${e}`;
    }
  };

  const rows = a.rows.map((r) => {
    const view = h('button', { type: 'button' }, `View page ${r.page}`);
    view.addEventListener('click', () => void show(r.page));
    const detail = r.difference
      ? h('td', {}, `At character ${r.difference.position}. PDF: `, h('code', {}, r.difference.pdf), ' Draft: ', h('code', {}, r.difference.draft))
      : h('td', {}, r.state === 'match' ? '' : describe(r));
    return h('tr', {}, h('td', {}, String(r.page)), h('td', {}, r.state), detail, h('td', {}, r.draftStatus + (r.draftRefs.length ? ` (${r.draftRefs.join(', ')})` : '')), h('td', {}, view));
  });

  result.append(
    h('section', { class: `decision ${cls}`, id: 'decision' }, h('h2', {}, a.decision.headline)),
    h('p', {}, 'Scope: compared text layer only. Reading order can affect results. Image-only pages need an external OCR workflow.'),
    ...(a.unexpectedDraftPages.length ? [h('p', { id: 'unexpected' }, `Draft pages not in the PDF: ${a.unexpectedDraftPages.map((u) => `${u.page} (${u.refs.join(', ')})`).join('; ')}`)] : []),
    exportBtn,
    h('h3', {}, 'Pages'),
    h('table', {}, h('caption', { class: 'sr-only' }, 'Page-level review'),
      h('thead', {}, h('tr', {}, ...['Page', 'Result', 'Detail', 'Draft record', 'View'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, ...rows)),
    viewTitle,
    viewer,
  );
  if (a.firstReviewPage !== null) await show(a.firstReviewPage);
  else if (a.rows.length) await show(a.rows[0]!.page);
}
