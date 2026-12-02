// The legendary animals (content/animals.json): every animal has a unique slug and picture from the credited X post,
// a reward as a range, a place and directions in words, a region we know, and a pin only where a map label backs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = JSON.parse(readFileSync('content/animals.json', 'utf8'));
const regions = new Set(JSON.parse(readFileSync('content/regions.json', 'utf8')).map((r: { id: string }) => r.id));
const map = JSON.parse(readFileSync('content/open-map.json', 'utf8'));
type A = { slug: string; name: string; secret: boolean; photo: string; place: string; region: string; where: string; note: string; reward: string; pin: { x: number; y: number } | null; pin_basis: string };
const list: A[] = doc.animals;

test('each animal has its own slug and picture', () => {
  assert.ok(list.length >= 11);
  assert.equal(new Set(list.map((a) => a.slug)).size, list.length);
  for (const a of list) assert.match(a.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  const ids = list.map((a) => a.photo);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{15}$/);
  assert.equal(new Set(ids).size, ids.length);
});

test('the pictures are credited to the post, and the facts to two guides', () => {
  assert.match(doc.source.url, /^https:\/\/x\.com\/\w{1,15}\/status\/\d+$/);
  assert.ok(doc.source.creator && doc.source.handle);
  assert.ok(doc.guides.length >= 2);
  for (const g of doc.guides) assert.match(g.url, /^https:\/\//);
});

test('every animal says where it is, in a region we know, and what it pays', () => {
  for (const a of list) {
    assert.ok(a.name && a.place && a.where && a.note, a.slug);
    assert.ok(regions.has(a.region), `${a.slug}: unknown region ${a.region}`);
    assert.match(a.reward, /^\$[\d,]+ to \$[\d,]+$/, a.slug);
  }
});

test('a pin sits on a named place of our map, and says which', () => {
  for (const a of list) {
    if (!a.pin) { assert.match(a.pin_basis, /^No label/, a.slug); continue; }
    assert.match(a.pin_basis, /^area: /, a.slug);
    const near = [...map.labels, ...map.districts].some((l: { x: number; y: number }) => Math.hypot(l.x - a.pin!.x, l.y - a.pin!.y) < 2);
    assert.ok(near, `${a.slug}: the pin is not on a map label`);
  }
});
