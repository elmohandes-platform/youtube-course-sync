import assert from 'node:assert/strict';
import test from 'node:test';
import { chunk, extractPlaylistId, formatDuration, parseDuration, slugify, stripPrefixes } from '../src/util.js';

test('parseDuration reads ISO 8601 lengths', () => {
  assert.equal(parseDuration('PT45S'), 45);
  assert.equal(parseDuration('PT12M'), 720);
  assert.equal(parseDuration('PT1H2M3S'), 3723);
  assert.equal(parseDuration('P1DT30S'), 86430);
});

test('parseDuration returns null for junk', () => {
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('PT'), null);
  assert.equal(parseDuration('nonsense'), null);
  assert.equal(parseDuration(undefined), null);
});

test('formatDuration is compact', () => {
  assert.equal(formatDuration(59), '0:59');
  assert.equal(formatDuration(754), '12:34');
  assert.equal(formatDuration(3723), '1:02:03');
  assert.equal(formatDuration(null), null);
});

test('extractPlaylistId accepts ids and URLs', () => {
  assert.equal(extractPlaylistId('PL1234567890123456'), 'PL1234567890123456');
  assert.equal(extractPlaylistId('https://www.youtube.com/playlist?list=PLabc123456789'), 'PLabc123456789');
  assert.equal(extractPlaylistId('https://www.youtube.com/watch?v=abc&list=PLxyz987654321'), 'PLxyz987654321');
  assert.equal(extractPlaylistId('https://www.youtube.com/embed/videoseries?list=PLembed123456'), 'PLembed123456');
  assert.equal(extractPlaylistId('https://example.com/nothing'), null);
  assert.equal(extractPlaylistId(''), null);
});

test('slugify keeps ids url safe', () => {
  assert.equal(slugify('Grade 7'), 'grade-7');
  assert.equal(slugify('Algebra (part 2)'), 'algebra-part-2');
  assert.equal(slugify('الجبر', 'section-1'), 'section-1');
});

test('stripPrefixes only removes configured prefixes', () => {
  assert.equal(stripPrefixes('Unit 1: Fractions', ['Unit 1:']), 'Fractions');
  assert.equal(stripPrefixes('unit 1: Fractions', ['Unit 1:']), 'Fractions');
  assert.equal(stripPrefixes('Fractions', ['Unit 1:']), 'Fractions');
  assert.equal(stripPrefixes('Fractions', []), 'Fractions');
});

test('chunk splits without dropping items', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 2), []);
});
