import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalJson, EvidenceInputError, reconcile, type Observation } from '../packages/evidence-core';

const keys = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 8 });
// Observations get explicit unique refs, as the contract requires.
const obsFor = (inv: string[]) =>
  fc
    .array(fc.record({ key: fc.oneof(fc.constantFrom(...inv), fc.string({ minLength: 1, maxLength: 3 })), value: fc.boolean() }), { maxLength: 14 })
    .map((arr): Observation<boolean>[] => arr.map((o, i) => ({ ...o, ref: `r${String(i).padStart(3, '0')}` })));

describe('reconcile examples', () => {
  it('classifies missing, unique, ambiguous and unexpected', () => {
    const r = reconcile(['a', 'b', 'c'], [
      { key: 'a', ref: 'x#1', value: 1 },
      { key: 'b', ref: 'x#2', value: 1 },
      { key: 'b', ref: 'x#3', value: 1 },
      { key: 'z', ref: 'x#4', value: 1 },
    ]);
    expect(r.records.map((x) => x.status)).toEqual(['unique', 'ambiguous', 'missing']);
    expect(r.unexpected.map((u) => u.key)).toEqual(['z']);
    expect(r.expectedCount).toBe(3);
  });
  it('rejects bad input', () => {
    expect(() => reconcile([], [])).toThrow(EvidenceInputError);
    expect(() => reconcile(['a', 'a'], [])).toThrow(/Duplicate/);
    expect(() => reconcile(['a'], [{ key: 'a', ref: '', value: 1 }])).toThrow(/reference/);
    expect(() => reconcile(['a'], [{ key: 'a', ref: 'r', value: 1 }, { key: 'a', ref: 'r', value: 2 }])).toThrow(/twice/);
  });
});

describe('P1 permutation stability', () => {
  it('reordering observations preserves the canonical result', () => {
    fc.assert(
      fc.property(
        keys.chain((inv) => fc.tuple(fc.constant(inv), obsFor(inv).chain((o) => fc.tuple(fc.constant(o), fc.shuffledSubarray(o, { minLength: o.length, maxLength: o.length }))))),
        ([inv, [obs, shuffled]]) => {
          expect(canonicalJson(reconcile(inv, shuffled))).toBe(canonicalJson(reconcile(inv, obs)));
        },
      ),
    );
  });
  it('outside-inventory observations do not change expected totals or inventory records', () => {
    fc.assert(
      fc.property(keys.chain((inv) => fc.tuple(fc.constant(inv), obsFor(inv))), ([inv, obs]) => {
        const inside = obs.filter((o) => inv.includes(o.key));
        const withOutside = [...inside, { key: '\u0000outside', ref: 'zz-outside', value: true }];
        const a = reconcile(inv, inside);
        const b = reconcile(inv, withOutside);
        expect(b.expectedCount).toBe(a.expectedCount);
        expect(b.records).toEqual(a.records);
        expect(b.counts).toEqual(a.counts);
      }),
    );
  });
});

describe('P3 duplicates never become a unique observation', () => {
  it('two observations for a key are ambiguous, even when values agree', () => {
    fc.assert(
      fc.property(keys, fc.boolean(), (inv, v) => {
        const k = inv[0]!;
        const r = reconcile(inv, [{ key: k, ref: 'a', value: v }, { key: k, ref: 'b', value: v }]);
        expect(r.records[0]!.status).toBe('ambiguous');
        expect(r.counts.unique).toBe(0);
      }),
    );
  });
});
