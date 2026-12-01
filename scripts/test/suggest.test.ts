// Unit tests for the floating search's suggestions (src/components/site/suggest.ts). Run: pnpm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggest, didYouMean, vocabulary, type Suggestion } from '../../src/components/site/suggest.ts';

const cands: Suggestion[] = [
  { kind: 'fit', label: 'Old Money 1', href: '/fits/1' },
  { kind: 'fit', label: 'Old money in Capri', href: '/fits/2' },
  { kind: 'style', label: 'Heist fits', query: 'Heist fits' },
  { kind: 'find', label: "The Skunk Ape (Florida's Bigfoot) and Kirk's cryptid questline", href: '/map?find=skunk' },
  { kind: 'question', label: 'Where is Bigfoot?', query: 'Where is Bigfoot?' },
  { kind: 'place', label: 'Vice Beach', query: 'Vice Beach' },
];

test('a half typed word completes', () => {
  assert.deepEqual(suggest(cands, 'old mo').map((s) => s.label), ['Old Money 1', 'Old money in Capri']);
  assert.deepEqual(suggest(cands, 'hei').map((s) => s.label), ['Heist fits']);
});

test('filler words are skipped, and an example question comes first', () => {
  assert.deepEqual(suggest(cands, 'where is bigf').map((s) => s.kind), ['question', 'find']);
  assert.deepEqual(suggest(cands, 'vice b').map((s) => s.kind), ['place']);
});

test('nothing typed, nothing suggested; no match, nothing suggested', () => {
  assert.deepEqual(suggest(cands, ''), []);
  assert.deepEqual(suggest(cands, 'zzz'), []);
});

test('a typo is swapped for the closest word the guide has', () => {
  const v = vocabulary(cands.map((c) => c.label));
  assert.equal(didYouMean(v, 'where is bigfot'), 'bigfoot');
  assert.equal(didYouMean(v, 'old monye'), 'old money');
  assert.equal(didYouMean(v, 'bigfoot'), null);
  assert.equal(didYouMean(vocabulary(['gold chain', 'chain', 'chien']), 'gold chian'), 'gold chain');
  assert.equal(didYouMean(vocabulary(['bet', 'gun']), 'best gun'), null);
  assert.equal(didYouMean(vocabulary(['circles of hell']), 'hello'), null);
});
