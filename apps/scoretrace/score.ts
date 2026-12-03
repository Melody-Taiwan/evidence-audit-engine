import { buildReport, EvidenceInputError, reconcile, type Finding, type Report, type Decision, type Reconciliation } from '../../packages/evidence-core';

export type Manifest = { caseIds: string[]; claimedResolvedCount: number };
export type Outcome = 'pass' | 'fail';
export type EvidenceRecord = { caseId: string; outcome: Outcome };

export type CaseState = 'pass' | 'fail' | 'missing' | 'ambiguous';
export type CaseRow = { caseId: string; state: CaseState; refs: string[]; outcomes: Outcome[] };

export type Analysis = {
  expected: number;
  passes: number;
  fails: number;
  missing: string[];
  ambiguous: string[];
  unexpected: { caseId: string; refs: string[] }[];
  lower: number;
  upper: number;
  evidenced: number;
  complete: boolean;
  claim: number;
  decision: Decision;
  rows: CaseRow[];
};

export function parseManifest(json: unknown): Manifest {
  const m = json as { caseIds?: unknown; claimedResolvedCount?: unknown } | null;
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new EvidenceInputError('Manifest must be a JSON object with "caseIds" and "claimedResolvedCount".');
  if (!Array.isArray(m.caseIds) || m.caseIds.length === 0) throw new EvidenceInputError('Manifest "caseIds" must be a non-empty array.');
  const seen = new Set<string>();
  m.caseIds.forEach((id, i) => {
    if (typeof id !== 'string' || id.trim() === '') throw new EvidenceInputError(`Manifest caseIds[${i}] must be a non-empty string.`);
    if (seen.has(id)) throw new EvidenceInputError(`Manifest case ID appears twice: ${id}`);
    seen.add(id);
  });
  const c = m.claimedResolvedCount;
  if (typeof c !== 'number' || !Number.isInteger(c)) throw new EvidenceInputError('"claimedResolvedCount" must be an integer.');
  if (c < 0 || c > m.caseIds.length) throw new EvidenceInputError(`Impossible claim: ${c} is outside 0 to ${m.caseIds.length} for ${m.caseIds.length} cases.`);
  return { caseIds: m.caseIds as string[], claimedResolvedCount: c };
}

export function parseEvidence(json: unknown): EvidenceRecord[] {
  if (!Array.isArray(json)) throw new EvidenceInputError('Evidence must be a JSON array of {"caseId","outcome"} records.');
  return json.map((r, i) => {
    const rec = r as { caseId?: unknown; outcome?: unknown } | null;
    if (!rec || typeof rec !== 'object') throw new EvidenceInputError(`Evidence record ${i + 1} must be an object.`);
    if (typeof rec.caseId !== 'string' || rec.caseId === '') throw new EvidenceInputError(`Evidence record ${i + 1}: "caseId" must be a non-empty string.`);
    if (rec.outcome !== 'pass' && rec.outcome !== 'fail') throw new EvidenceInputError(`Evidence record ${i + 1}: "outcome" must be "pass" or "fail".`);
    return { caseId: rec.caseId, outcome: rec.outcome };
  });
}

export function parseJsonText(text: string, label: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new EvidenceInputError(`${label} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function analyze(manifest: Manifest, evidence: EvidenceRecord[], evidenceName = 'evidence.json'): Analysis {
  const rec: Reconciliation<Outcome> = reconcile(
    manifest.caseIds,
    evidence.map((e, i) => ({ key: e.caseId, ref: `${evidenceName}#record ${i + 1}`, value: e.outcome })),
  );
  const rows: CaseRow[] = rec.records.map((r) => ({
    caseId: r.key,
    state: r.status === 'unique' ? r.observations[0]!.value : r.status,
    refs: r.refs,
    outcomes: r.observations.map((o) => o.value),
  }));
  const passes = rows.filter((r) => r.state === 'pass').length;
  const fails = rows.filter((r) => r.state === 'fail').length;
  const missing = rows.filter((r) => r.state === 'missing').map((r) => r.caseId);
  const ambiguous = rows.filter((r) => r.state === 'ambiguous').map((r) => r.caseId);
  const expected = manifest.caseIds.length;
  const lower = passes;
  const upper = expected - fails;
  const complete = missing.length === 0 && ambiguous.length === 0;
  const claim = manifest.claimedResolvedCount;
  let decision: Decision;
  if (claim < lower || claim > upper) {
    decision = {
      status: 'contradicted',
      headline: `Claim contradicted: ${claim} resolved is outside the possible range ${lower} to ${upper} of ${expected} cases.`,
    };
  } else if (complete) {
    decision = { status: 'supported', headline: `Claim supported: all ${expected} cases have one record and exactly ${lower} resolved.` };
  } else {
    decision = {
      status: 'undetermined',
      headline: `Claim undetermined: ${claim} is within ${lower} to ${upper}, but ${missing.length} missing and ${ambiguous.length} ambiguous cases are unknown.`,
    };
  }
  return {
    expected, passes, fails, missing, ambiguous,
    unexpected: rec.unexpected.map((u) => ({ caseId: u.key, refs: u.refs })),
    lower, upper, evidenced: rec.counts.unique, complete, claim, decision, rows,
  };
}

export function toReport(a: Analysis, files: { manifest: string; evidence: string }): Report {
  const findings: Finding[] = [];
  if (a.decision.status === 'contradicted') {
    findings.push({ kind: 'claim-contradicted', subject: String(a.claim), message: a.decision.headline, refs: [] });
  }
  for (const id of a.missing) findings.push({ kind: 'missing-case', subject: id, message: `No record for ${id}. Its result is unknown.`, refs: [] });
  for (const r of a.rows.filter((x) => x.state === 'ambiguous')) {
    findings.push({ kind: 'ambiguous-case', subject: r.caseId, message: `${r.refs.length} records for ${r.caseId}. Its result is unknown, even if they agree.`, refs: r.refs });
  }
  for (const u of a.unexpected) findings.push({ kind: 'unexpected-case', subject: u.caseId, message: `${u.caseId} is not in the manifest and is not counted.`, refs: u.refs });
  return buildReport({
    tool: 'scoretrace',
    decision: a.decision,
    findings,
    summary: {
      expectedCases: a.expected, uniquelyEvidenced: a.evidenced, passes: a.passes, fails: a.fails,
      missing: a.missing.length, ambiguous: a.ambiguous.length, unexpected: a.unexpected.length,
      lowerBound: a.lower, upperBound: a.upper, claimedResolvedCount: a.claim,
    },
    details: { inputs: files, cases: a.rows.map((r) => ({ caseId: r.caseId, state: r.state, refs: r.refs })) },
  });
}
