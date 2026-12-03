import { canonicalJson, EvidenceInputError } from '../../packages/evidence-core';
import { downloadText, h, readFileText } from '../shared';
import { analyze, parseEvidence, parseJsonText, parseManifest, toReport, type Analysis } from './score';
import manifestExample from './demo/manifest.json?raw';
import incompleteExample from './demo/evidence-incomplete.json?raw';
import completeExample from './demo/evidence-complete.json?raw';

type Source = { name: string; read: () => Promise<string> };
const state: { manifest?: Source; evidence?: Source } = {};
let latestRun = 0;

const app = document.getElementById('app')!;
const manifestInput = h('input', { type: 'file', accept: '.json,application/json', id: 'manifest-file' });
const evidenceInput = h('input', { type: 'file', accept: '.json,application/json', id: 'evidence-file' });
const status = h('p', { id: 'load-status', role: 'status' });
const result = h('div', { id: 'result', 'aria-live': 'polite' });

app.append(
  h('p', {}, 'Does the per-case evidence support a published resolved count? Files are read in your browser and never uploaded.'),
  h('fieldset', {}, h('legend', {}, 'Your files'),
    h('p', {}, h('label', { for: 'manifest-file' }, 'Manifest JSON '), manifestInput),
    h('p', {}, h('label', { for: 'evidence-file' }, 'Evidence JSON '), evidenceInput)),
  h('fieldset', {}, h('legend', {}, 'Examples'),
    exampleButton('Load example: incomplete evidence', incompleteExample, 'evidence-incomplete.json'),
    document.createTextNode(' '),
    exampleButton('Load example: complete evidence', completeExample, 'evidence-complete.json')),
  status,
  result,
  h('details', {}, h('summary', {}, 'Input format'),
    h('p', {}, 'Manifest: ', h('code', {}, '{"caseIds":["case-01"],"claimedResolvedCount":1}')),
    h('p', {}, 'Evidence: ', h('code', {}, '[{"caseId":"case-01","outcome":"pass"}]')),
    h('p', {}, 'Outcomes are "pass" or "fail". A case with no record, or with more than one record, counts as unknown.')),
);

function exampleButton(label: string, evidence: string, name: string): HTMLButtonElement {
  const b = h('button', { type: 'button' }, label);
  b.addEventListener('click', () => {
    state.manifest = { name: 'manifest.json', read: async () => manifestExample };
    state.evidence = { name, read: async () => evidence };
    void run();
  });
  return b;
}

manifestInput.addEventListener('change', () => {
  const f = manifestInput.files?.[0];
  state.manifest = f ? { name: f.name, read: () => readFileText(f) } : undefined;
  void run();
});
evidenceInput.addEventListener('change', () => {
  const f = evidenceInput.files?.[0];
  state.evidence = f ? { name: f.name, read: () => readFileText(f) } : undefined;
  void run();
});

async function run(): Promise<void> {
  const runId = ++latestRun;
  const { manifest: manifestFile, evidence: evidenceFile } = state;
  result.replaceChildren();
  status.className = '';
  if (!manifestFile || !evidenceFile) {
    status.textContent = `Loaded: ${[manifestFile && 'manifest', evidenceFile && 'evidence'].filter(Boolean).join(' and ') || 'nothing yet'}. Choose both files, or load an example.`;
    return;
  }
  status.textContent = 'Reading the score evidence…';
  try {
    const [manifestText, evidenceText] = await Promise.all([manifestFile.read(), evidenceFile.read()]);
    if (runId !== latestRun) return;
    const manifest = parseManifest(parseJsonText(manifestText, manifestFile.name));
    const evidence = parseEvidence(parseJsonText(evidenceText, evidenceFile.name));
    const a = analyze(manifest, evidence, evidenceFile.name);
    status.textContent = `Checked ${manifestFile.name} against ${evidenceFile.name}.`;
    render(a, { manifest: manifestFile.name, evidence: evidenceFile.name });
  } catch (e) {
    if (runId !== latestRun) return;
    status.className = 'error';
    status.textContent = `Input problem: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function render(a: Analysis, files: { manifest: string; evidence: string }): void {
  const cls = a.decision.status === 'supported' ? 'ok' : a.decision.status === 'contradicted' ? 'bad' : 'unknown';
  const report = toReport(a, files);
  const exportBtn = h('button', { type: 'button', class: 'primary' }, 'Download report (JSON)');
  exportBtn.addEventListener('click', () => downloadText('scoretrace-report.json', canonicalJson(report) + '\n'));

  const findings = h('ol', { id: 'findings' }, ...report.findings.map((f) =>
    h('li', {}, f.message + (f.refs.length ? ` (${f.refs.join(', ')})` : ''))));

  const rows = a.rows.map((r) => h('tr', {},
    h('td', {}, r.caseId), h('td', {}, r.state), h('td', {}, r.refs.join(', ') || 'none')));

  const formatPercent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });
  const below = formatPercent.format(a.lower / a.expected);
  const above = formatPercent.format(a.upper / a.expected);
  const score = a.lower === a.upper ? below : `${below} to ${above}`;
  const metric = (label: string, value: string, detail: string) => h('div', {},
    h('dt', {}, label), h('dd', {}, value, h('small', {}, detail)));
  result.append(
    h('section', { class: `decision ${cls}`, id: 'decision' }, h('h2', {}, a.decision.headline)),
    h('dl', { class: 'metrics', id: 'interval' },
      metric('Claimed score', formatPercent.format(a.claim / a.expected), `${a.claim} of ${a.expected} cases`),
      metric('Possible score', score, `${a.lower} to ${a.upper} of ${a.expected} cases`),
      metric('Evidence coverage', formatPercent.format(a.evidenced / a.expected), `${a.passes} pass, ${a.fails} fail`)),
    report.findings.length ? h('h3', {}, 'Findings') : h('p', {}, 'No missing, ambiguous, or unexpected records.'),
    findings,
    exportBtn,
    h('h3', {}, 'Cases'),
    h('table', {}, h('caption', { class: 'sr-only' }, 'Per-case evidence'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Case'), h('th', { scope: 'col' }, 'Evidence'), h('th', { scope: 'col' }, 'Source'))),
      h('tbody', {}, ...rows)),
  );
}
