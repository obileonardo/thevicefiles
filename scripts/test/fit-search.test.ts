// Unit tests for fits in the floating search (src/components/site/fitSearch.ts). Run: pnpm test.
// Uses the real fits, so a question that stops finding its answer after a content change fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchFits, asksForFits, fitQueryWords, styleOf, type FitEntry } from '../../src/components/site/fitSearch.ts';

type Raw = { styles: { id: string; label: string }[]; outfits: { id: string; name: string; player: string; likes: number; styles: string[]; items: { name: string }[] }[] };
const raw: Raw = JSON.parse(readFileSync(new URL('../../content/fits.json', import.meta.url), 'utf8'));
const label = new Map(raw.styles.map((s) => [s.id, s.label]));
const fits: FitEntry[] = raw.outfits.map((f) => ({ id: f.id, name: f.name, player: f.player, styles: f.styles.map((s) => label.get(s) ?? s), styleIds: f.styles, photo: '', likes: f.likes, pieces: f.items.map((i) => i.name) }));

test('clothing words mark a fits question and are not searched for', () => {
  assert.equal(asksForFits('old money outfit'), true);
  assert.equal(asksForFits('where can I buy white sneakers'), true);
  assert.equal(asksForFits('where is the ufo'), false);
  assert.deepEqual(fitQueryWords('where can I buy an old money outfit'), ['old', 'money']);
});

test('a fit name question lists those fits first', () => {
  const r = searchFits(fits, 'old money outfit');
  assert.ok(r.list.length > 0 && r.strong);
  assert.match(r.list[0].name, /old money/i);
});

test('a piece question finds fits with that piece', () => {
  const r = searchFits(fits, 'where can I buy a gold chain');
  assert.ok(r.list.length > 0);
  assert.ok(r.list[0].pieces.some((p) => /chain/i.test(p) && /gold/i.test(p)), r.list[0].name);
});

test('a style question names the style', () => {
  assert.equal(styleOf(fits, 'heist fits')?.id, 'heist');
});

test('a question that is not about clothes is not a strong fits match', () => {
  assert.equal(searchFits(fits, 'what is the fastest car').strong, false);
});
