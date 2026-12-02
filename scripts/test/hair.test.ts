// Lucia's hair (content/hair.json): every salon is a known store with a place on our map, every picture is one of the
// post's on X's image server, used once, and the credit points at the post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const hair = JSON.parse(readFileSync('content/hair.json', 'utf8'));
const fits = JSON.parse(readFileSync('content/fits.json', 'utf8'));
const stores = new Map(fits.stores.map((s: { id: string }) => [s.id, s]));

test('every salon is a known store on the map', () => {
  assert.ok(hair.salons.length > 0);
  for (const s of hair.salons) {
    const st = stores.get(s.store) as { kind: string; x: number; y: number } | undefined;
    assert.ok(st, `unknown store ${s.store}`);
    assert.equal(st.kind, 'Hair & Beauty', `${s.store} is not a salon`);
    assert.ok(Number.isFinite(st.x) && Number.isFinite(st.y));
    assert.ok(s.note.length > 0);
  }
  assert.equal(new Set(hair.salons.map((s: { store: string }) => s.store)).size, hair.salons.length, 'a salon is listed twice');
});

test('pictures are X media ids, each used once, credited to the post', () => {
  const ids = hair.salons.flatMap((s: { photos: string[] }) => s.photos);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{15}$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(hair.source.url, /^https:\/\/x\.com\/\w{1,15}\/status\/\d+$/);
  assert.ok(hair.source.creator && hair.source.handle);
});

test('the floating search leads with the page when its title holds every word', async () => {
  const { titleHoldsAll, searchPages } = await import('../../src/components/site/pageSearch.ts');
  const page = { title: "Lucia's hair", kind: 'Fits', href: '/fits/hair', text: 'hairstyles haircut salon barber' };
  assert.equal(titleHoldsAll(page, 'lucia hair'), true);
  assert.equal(titleHoldsAll(page, "where's lucia's hair"), true);
  assert.equal(titleHoldsAll(page, 'lucia banshee'), false);
  assert.equal(searchPages([page], 'where can i get a haircut')[0]?.href, '/fits/hair');
});
