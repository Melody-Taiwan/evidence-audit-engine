import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { analyze, parseEvidence, parseManifest, toReport, type EvidenceRecord } from '../apps/scoretrace/score';
import { canonicalJson, EvidenceInputError } from '../packages/evidence-core';

const demo = (n: string) => JSON.parse(readFileSync(`apps/scoretrace/demo/${n}`, 'utf8'));
const manifest = parseManifest(demo('manifest.json'));

describe('ScoreTrace examples', () => {
  it('incomplete sample: 6 pass, 2 fail, 2 missing, claim 9 is contradicted', () => {
    const a = analyze(manifest, parseEvidence(demo('evidence-incomplete.json')));
    expect([a.expected, a.passes, a.fails, a.missing.length]).toEqual([10, 6, 2, 2]);
    expect([a.lower, a.upper]).toEqual([6, 8]);
    expect(a.decision.status).toBe('contradicted');
    expect(toReport(a, { manifest: 'm', evidence: 'e' }).findings[0]!.kind).toBe('claim-contradicted');
  });
  it('complete variant resolves both missing cases', () => {
    const a = analyze(manifest, parseEvidence(demo('evidence-complete.json')));
    expect(a.missing).toEqual([]);
    expect([a.lower, a.upper]).toEqual([8, 8]);
    expect(a.decision.status).toBe('contradicted');
  });
  it('supported, undetermined, ambiguous and unexpected cases', () => {
    const m = parseManifest({ caseIds: ['a', 'b'], claimedResolvedCount: 1 });
    expect(analyze(m, [{ caseId: 'a', outcome: 'pass' }, { caseId: 'b', outcome: 'fail' }]).decision.status).toBe('supported');
    expect(analyze(m, [{ caseId: 'a', outcome: 'pass' }]).decision.status).toBe('undetermined');
    const dup = analyze(m, [{ caseId: 'a', outcome: 'pass' }, { caseId: 'a', outcome: 'pass' }, { caseId: 'b', outcome: 'fail' }, { caseId: 'zzz', outcome: 'pass' }]);
    expect(dup.ambiguous).toEqual(['a']);
    expect(dup.decision.status).toBe('undetermined');
    expect(dup.unexpected.map((u) => u.caseId)).toEqual(['zzz']);
    expect(dup.expected).toBe(2);
  });
  it('rejects impossible claims and malformed input', () => {
    expect(() => parseManifest({ caseIds: ['a'], claimedResolvedCount: 2 })).toThrow(EvidenceInputError);
    expect(() => parseManifest({ caseIds: ['a', 'a'], claimedResolvedCount: 1 })).toThrow(/twice/);
    expect(() => parseManifest({ caseIds: ['a'], claimedResolvedCount: 0.5 })).toThrow(EvidenceInputError);
    expect(() => parseEvidence([{ caseId: 'a', outcome: 'maybe' }])).toThrow(/record 1/);
  });
  it('report export is deterministic and versioned', () => {
    const a = analyze(manifest, parseEvidence(demo('evidence-incomplete.json')));
    const r1 = canonicalJson(toReport(a, { manifest: 'm', evidence: 'e' }));
    expect(r1).toBe(canonicalJson(toReport(a, { manifest: 'm', evidence: 'e' })));
    expect(JSON.parse(r1)).toMatchObject({ schema: 'evidence-audit/report', version: 1, tool: 'scoretrace' });
  });
});

const ids = fc.integer({ min: 1, max: 12 }).map((n) => Array.from({ length: n }, (_, i) => `c${i}`));
const outcomes = (n: number) => fc.array(fc.constantFrom<'pass' | 'fail'>('pass', 'fail'), { minLength: n, maxLength: n });

describe('P2 monotonicity of removing a known result', () => {
  it('cannot raise coverage or the lower bound, or lower the upper bound', () => {
    fc.assert(
      fc.property(ids.chain((c) => fc.tuple(fc.constant(c), outcomes(c.length), fc.nat(c.length - 1))), ([caseIds, outs, drop]) => {
        const m = { caseIds, claimedResolvedCount: 0 };
        const full: EvidenceRecord[] = caseIds.map((caseId, i) => ({ caseId, outcome: outs[i]! }));
        const fewer = full.filter((_, i) => i !== drop);
        const a = analyze(m, full);
        const b = analyze(m, fewer);
        expect(b.evidenced).toBeLessThanOrEqual(a.evidenced);
        expect(b.lower).toBeLessThanOrEqual(a.lower);
        expect(b.upper).toBeGreaterThanOrEqual(a.upper);
      }),
    );
  });
});

describe('P3 duplicates', () => {
  it('a duplicate never adds a resolved case or verifies an unknown case', () => {
    fc.assert(
      fc.property(ids.chain((c) => fc.tuple(fc.constant(c), outcomes(c.length), fc.nat(c.length - 1), fc.constantFrom<'pass' | 'fail'>('pass', 'fail'))), ([caseIds, outs, k, extra]) => {
        const m = { caseIds, claimedResolvedCount: 0 };
        const base: EvidenceRecord[] = caseIds.map((caseId, i) => ({ caseId, outcome: outs[i]! }));
        const a = analyze(m, base);
        const b = analyze(m, [...base, { caseId: caseIds[k]!, outcome: extra }]);
        expect(b.passes).toBeLessThanOrEqual(a.passes);
        expect(b.evidenced).toBe(a.evidenced - 1);
        expect(b.ambiguous).toContain(caseIds[k]);
      }),
    );
    // A duplicate of an unknown (missing) case becomes ambiguous, never verified.
    const m = { caseIds: ['a', 'b'], claimedResolvedCount: 1 };
    const r = analyze(m, [{ caseId: 'b', outcome: 'pass' }, { caseId: 'b', outcome: 'pass' }]);
    expect(r.evidenced).toBe(0);
    expect(r.passes).toBe(0);
  });
});
