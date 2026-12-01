// Unit tests for the smart search (Chime, 2 Dec 2026: "I searched Banshee … it did not pull up the car"): cars and
// weapons are found by name, part of a name, make, class, real car and kind (src/lib/map-fields.ts keywords; search.ts),
// the more exact ones first; and the site's pages are found by their titles (pageSearch.ts). Run: pnpm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchFields } from '../../src/lib/map-fields.ts';
import { matchesSearch, searchRank, setSearchCorpus } from '../../src/components/map/search.ts';
import { searchPages } from '../../src/components/site/pageSearch.ts';
import type { MapFind } from '../../src/components/map/types.ts';
import type { Find } from '../../src/lib/content.ts';

const finds = (JSON.parse(readFileSync(new URL('../../content/finds.json', import.meta.url), 'utf8')) as Find[]).filter((f) => f.status === 'published' && !f.mature);
const corpus = finds.map(searchFields) as unknown as MapFind[];
setSearchCorpus(corpus);
const hits = (q: string) => corpus.filter((f) => matchesSearch(f, q)).sort((a, b) => searchRank(b, q) - searchRank(a, q));
const slugs = (q: string) => hits(q).map((f) => f.slug);

test('the Banshee is found by its name, part of it, and its maker', () => {
  for (const q of ['banshee', 'bansh', 'Bravado Banshee', 'dodge viper']) assert.ok(slugs(q).includes('banshee-sunrise-premium-autos'), q);
});

test('cars and weapons carry their own page and short name', () => {
  const b = corpus.find((f) => f.slug === 'banshee-sunrise-premium-autos')!;
  assert.equal(b.href, '/vehicles/banshee-sunrise-premium-autos');
  assert.equal(b.rideName, 'Bravado Banshee');
  const w = corpus.find((f) => f.category === 'weapon')!;
  assert.match(w.href ?? '', /^\/weapons\//);
});

test('"where can I find luxury cars" lists the luxury cars first, and not the muscle cars', () => {
  const list = hits('Where can I find luxury cars?');
  const top = list.filter((f) => searchRank(f, 'Where can I find luxury cars?') >= 2.75).map((f) => f.slug);
  for (const s of ['bourbon-windsor-stockyard-studio', 'andrew-node-thrax-starfish', 'charred-toros-la-perle']) assert.ok(top.includes(s), s);
  assert.ok(!top.includes('firebug-dominator-port-gellhorn'));
});

test('a kind of weapon puts those weapons above the rest', () => {
  const q = 'pistol';
  const list = hits(q).filter((f) => f.category === 'weapon');
  const first = list[0];
  assert.ok(first.keywords && /pistol|revolver/i.test(first.keywords), first.slug);
});

test('a real car brand finds the car based on it', () => {
  assert.ok(slugs('lamborghini').includes('charred-toros-la-perle'));
  assert.ok(slugs('rolls royce').includes('bourbon-windsor-stockyard-studio'));
});

test('pages are found by title, whole words first', () => {
  const pages = [
    { title: 'Rare vehicles', kind: 'Section', href: '/vehicles', text: 'cars rare vehicles' },
    { title: 'Carcer City, home of Manhunt', kind: 'GTAverse', href: '/gtaverse/carcer', text: 'manhunt' },
    { title: 'Wanted level and heat', kind: 'Explainer', href: '/explainers/wanted', text: 'police stars' },
  ];
  assert.deepEqual(searchPages(pages, 'cars').map((p) => p.href), ['/vehicles']);
  assert.deepEqual(searchPages(pages, 'wanted level').map((p) => p.href), ['/explainers/wanted']);
  assert.deepEqual(searchPages(pages, 'carc').map((p) => p.href), ['/gtaverse/carcer']);
});
