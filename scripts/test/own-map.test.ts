// The SVG reader behind our own map (scripts/map/own-map-lib.mjs): a hand edit in Figma or Illustrator must land in
// the poster's pixel space whatever the export does (group transforms, a shifted viewBox, curves, arcs, shapes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svgToFeatures, pathToLists, parseTransform } from '../map/own-map-lib.mjs';

test('layers by group id, nested groups and named shapes', () => {
  const svg = `<svg viewBox="0 0 5775 7900"><g id="land"><g><rect x="10" y="20" width="100" height="50"/></g></g>
    <g id="counties"><path id="Vice-Dale County" d="M0 0 H100 V100 H0 Z"/></g>
    <g id="labels"><circle id="Vice City" cx="300" cy="400" r="4"/></g><g id="guide-poster"><rect width="9" height="9"/></g><g id="scribbles"/></svg>`;
  const { features, unknown } = svgToFeatures(svg);
  assert.deepEqual(features.map((f) => f.layer), ['land', 'counties', 'labels']);
  assert.deepEqual(features[0].points, [[10, 20], [110, 20], [110, 70], [10, 70]]);
  assert.equal(features[1].name, 'Vice-Dale County');
  assert.deepEqual(features[2], { layer: 'labels', kind: 'point', name: 'Vice City', at: [300, 400] });
  assert.deepEqual(unknown, ['scribbles']);
});

test('transforms and a shifted viewBox are applied', () => {
  const svg = `<svg viewBox="100 50 5775 7900"><g id="roads-main" transform="translate(10 5)"><line x1="100" y1="50" x2="200" y2="50" transform="scale(2)"/></g></svg>`;
  const { features } = svgToFeatures(svg);
  assert.deepEqual(features[0].points, [[110, 55], [310, 55]]);
  assert.deepEqual(parseTransform('rotate(90 10 10)').map((v) => Math.round(v * 1000) / 1000), [0, 1, -1, 0, 20, 0]);
});

test('relative commands, curves and arcs flatten to points that end in the right place', () => {
  const [a] = pathToLists('m10 10 l10 0 c5 0 10 5 10 10 a10 10 0 0 1 -10 10 z');
  assert.equal(a.closed, true);
  const last = a.points.at(-1);
  assert.deepEqual(last.map(Math.round), [20, 30]);
  assert.ok(a.points.length > 20);
  const [b] = pathToLists('M0 0 Q 50 100 100 0 T 200 0');
  assert.deepEqual(b.points.at(-1).map(Math.round), [200, 0]);
});
