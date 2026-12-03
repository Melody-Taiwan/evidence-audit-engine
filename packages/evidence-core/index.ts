// Shared, domain-neutral evidence reconciliation and report contract.
// No benchmark or PDF knowledge lives here.

export class EvidenceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EvidenceInputError';
  }
}

/** One observation. `ref` is an explicit stable source reference, e.g. "evidence.json#record 3". */
export type Observation<T = unknown> = { key: string; ref: string; value: T };

export type KeyStatus = 'missing' | 'ambiguous' | 'unique';

export type KeyRecord<T = unknown> = {
  key: string;
  status: KeyStatus;
  refs: string[];
  /** All observations for the key, sorted by ref. Length 0, 1, or more. */
  observations: Observation<T>[];
};

export type Reconciliation<T = unknown> = {
  /** One record per inventory key, in inventory order. */
  records: KeyRecord<T>[];
  /** Observations whose key is not in the inventory, grouped by key (sorted). They never change the denominator. */
  unexpected: { key: string; refs: string[]; observations: Observation<T>[] }[];
  expectedCount: number;
  counts: { missing: number; ambiguous: number; unique: number };
};

const byRef = (a: { ref: string }, b: { ref: string }) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0);

export function reconcile<T>(inventory: readonly string[], observations: readonly Observation<T>[]): Reconciliation<T> {
  if (inventory.length === 0) throw new EvidenceInputError('The inventory must contain at least one key.');
  const expected = new Set<string>();
  for (const key of inventory) {
    if (typeof key !== 'string' || key === '') throw new EvidenceInputError('Inventory keys must be non-empty strings.');
    if (expected.has(key)) throw new EvidenceInputError(`Duplicate inventory key: ${key}`);
    expected.add(key);
  }
  const seenRefs = new Set<string>();
  const groups = new Map<string, Observation<T>[]>();
  for (const o of observations) {
    if (typeof o.key !== 'string' || o.key === '') throw new EvidenceInputError('Observation keys must be non-empty strings.');
    if (typeof o.ref !== 'string' || o.ref === '') throw new EvidenceInputError('Every observation needs a non-empty source reference.');
    if (seenRefs.has(o.ref)) throw new EvidenceInputError(`Source reference used twice: ${o.ref}`);
    seenRefs.add(o.ref);
    const list = groups.get(o.key);
    if (list) list.push(o);
    else groups.set(o.key, [o]);
  }
  const counts = { missing: 0, ambiguous: 0, unique: 0 };
  const records: KeyRecord<T>[] = inventory.map((key) => {
    const obs = (groups.get(key) ?? []).slice().sort(byRef);
    const status: KeyStatus = obs.length === 0 ? 'missing' : obs.length === 1 ? 'unique' : 'ambiguous';
    counts[status]++;
    return { key, status, refs: obs.map((o) => o.ref), observations: obs };
  });
  const unexpected = [...groups.entries()]
    .filter(([key]) => !expected.has(key))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, list]) => {
      const obs = list.slice().sort(byRef);
      return { key, refs: obs.map((o) => o.ref), observations: obs };
    });
  return { records, unexpected, expectedCount: inventory.length, counts };
}

// ---- Report contract -------------------------------------------------------

export const REPORT_SCHEMA = 'evidence-audit/report';
export const REPORT_VERSION = 1;

export type Decision = {
  /** 'unknown' is used whenever evidence is missing, ambiguous, or unreadable. */
  status: 'supported' | 'contradicted' | 'undetermined' | 'review-needed' | 'no-differences-found';
  headline: string;
};

export type Finding = { kind: string; subject: string; message: string; refs: string[] };

export type Report = {
  schema: typeof REPORT_SCHEMA;
  version: typeof REPORT_VERSION;
  tool: 'scoretrace' | 'texttrace';
  decision: Decision;
  /** First actionable finding first. */
  findings: Finding[];
  summary: Record<string, number | string>;
  details: unknown;
};

export function buildReport(r: Omit<Report, 'schema' | 'version'>): Report {
  return { schema: REPORT_SCHEMA, version: REPORT_VERSION, ...r };
}

/** Deterministic JSON: object keys sorted, no timestamps. */
export function canonicalJson(value: unknown, indent = 2): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, sort(x)]));
    }
    return v;
  };
  return JSON.stringify(sort(value), null, indent);
}
