// Lucia's and Jason's hair (content/hair.json): every salon is a known store with a place on our map, every picture is
// one of the post's on X's image server, used once, and each character's credit points at their post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const hair = JSON.parse(readFileSync('content/hair.json', 'utf8'));
const fits = JSON.parse(readFileSync('content/fits.json', 'utf8'));
const stores = new Map(fits.stores.map((s: { id: string }) => [s.id, s]));
type Person = { character: string; slug: string; source: { url: string; creator: string; handle: string }; salons: { store: string; note: string; photos: string[] }[] };
const people: Person[] = hair.people;

test('each character has a page slug of their own', () => {
  assert.ok(people.length >= 2);
  assert.equal(people[0].slug, 'lucia', "Lucia's page keeps /fits/hair");
  assert.equal(new Set(people.map((p) => p.slug)).size, people.length);
  for (const p of people) assert.match(p.slug, /^[a-z]+$/);
});

test('every salon is a known store on the map', () => {
  for (const p of people) {
    assert.ok(p.salons.length > 0, p.character);
    for (const s of p.salons) {
      const st = stores.get(s.store) as { kind: string; x: number; y: number } | undefined;
      assert.ok(st, `unknown store ${s.store} (${p.character})`);
      assert.equal(st.kind, 'Hair & Beauty', `${s.store} is not a salon`);
      assert.ok(Number.isFinite(st.x) && Number.isFinite(st.y));
      assert.ok(s.note.length > 0);
    }
    assert.equal(new Set(p.salons.map((s) => s.store)).size, p.salons.length, `a salon is listed twice for ${p.character}`);
  }
});

test('pictures are X media ids, each used once, credited to the post', () => {
  const ids = people.flatMap((p) => p.salons.flatMap((s) => s.photos));
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{15}$/);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of people) {
    assert.match(p.source.url, /^https:\/\/x\.com\/\w{1,15}\/status\/\d+$/);
    assert.ok(p.source.creator && p.source.handle);
  }
});

test('the floating search leads with the page when its title holds every word', async () => {
  const { titleHoldsAll, searchPages } = await import('../../src/components/site/pageSearch.ts');
  const lucia = { title: "Lucia's hair", kind: 'Fits', href: '/fits/hair', text: 'lucia hairstyles haircut salon barber' };
  const jason = { title: "Jason's hair", kind: 'Fits', href: '/fits/hair/jason', text: 'jason hairstyles haircut salon barber' };
  assert.equal(titleHoldsAll(lucia, 'lucia hair'), true);
  assert.equal(titleHoldsAll(lucia, "where's lucia's hair"), true);
  assert.equal(titleHoldsAll(lucia, 'lucia banshee'), false);
  assert.equal(searchPages([lucia, jason], 'where can i get a haircut')[0]?.href, '/fits/hair');
  assert.equal(searchPages([lucia, jason], 'jason hair')[0]?.href, '/fits/hair/jason');
});
