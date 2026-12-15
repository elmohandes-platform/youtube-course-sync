import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeConfig } from '../src/config.js';
import { buildCourse, flattenLessons, isUsableItem, sortByAddedAt } from '../src/lessons.js';

const config = normalizeConfig({
  strip_title_prefixes: ['Unit 1:'],
  stages: [
    {
      id: 'grade-7',
      title: 'Grade 7',
      group: 'Middle school',
      sections: [{ title: 'Algebra', playlist: 'PLtestplaylist01' }],
    },
  ],
});

function item({ videoId, title, publishedAt, position, privacy = 'public' }) {
  return {
    snippet: {
      title,
      publishedAt,
      position,
      resourceId: videoId ? { videoId } : {},
      thumbnails: { default: { url: `https://i.ytimg.com/vi/${videoId}/default.jpg` } },
    },
    status: { privacyStatus: privacy },
  };
}

test('removed and private videos are skipped', () => {
  assert.equal(isUsableItem(item({ videoId: 'a', title: 'Fine', publishedAt: 'x', position: 0 })), true);
  assert.equal(isUsableItem(item({ videoId: 'a', title: 'Deleted video', publishedAt: 'x', position: 0 })), false);
  assert.equal(isUsableItem(item({ videoId: 'a', title: 'Private video', publishedAt: 'x', position: 0 })), false);
  assert.equal(isUsableItem(item({ videoId: 'a', title: 'Hidden', publishedAt: 'x', position: 0, privacy: 'private' })), false);
  assert.equal(isUsableItem(item({ title: 'No video id', publishedAt: 'x', position: 0 })), false);
});

test('items sort by the date they were added', () => {
  const sorted = sortByAddedAt([
    item({ videoId: 'c', title: 'C', publishedAt: '2026-03-01T00:00:00Z', position: 2 }),
    item({ videoId: 'a', title: 'A', publishedAt: '2026-01-01T00:00:00Z', position: 0 }),
    item({ videoId: 'b', title: 'B', publishedAt: '2026-02-01T00:00:00Z', position: 1 }),
  ]);
  assert.deepEqual(sorted.map((entry) => entry.snippet.resourceId.videoId), ['a', 'b', 'c']);
});

test('buildCourse numbers lessons and joins durations', () => {
  const playlists = new Map([['PLtestplaylist01', [
    item({ videoId: 'vid-b', title: 'Unit 1: Lesson B', publishedAt: '2026-01-02T00:00:00Z', position: 1 }),
    item({ videoId: 'vid-a', title: 'Unit 1: Lesson A', publishedAt: '2026-01-01T00:00:00Z', position: 0 }),
    item({ videoId: 'vid-x', title: 'Deleted video', publishedAt: '2026-01-03T00:00:00Z', position: 2 }),
  ]]]);
  const durations = new Map([['vid-a', 600], ['vid-b', 3723]]);

  const course = buildCourse(config, { playlists, durations, now: new Date('2026-05-01T00:00:00Z') });

  assert.equal(course.generated_at, '2026-05-01T00:00:00.000Z');
  const [stage] = course.stages;
  assert.equal(stage.id, 'grade-7');
  assert.equal(stage.group, 'Middle school');
  const [section] = stage.sections;
  assert.equal(section.id, 'grade-7-algebra');
  assert.equal(section.playlist_id, 'PLtestplaylist01');
  assert.deepEqual(section.lessons.map((lesson) => lesson.id), ['grade-7-algebra-1', 'grade-7-algebra-2']);
  assert.deepEqual(section.lessons.map((lesson) => lesson.video_id), ['vid-a', 'vid-b']);
  assert.deepEqual(section.lessons.map((lesson) => lesson.title), ['Lesson A', 'Lesson B']);
  assert.deepEqual(section.lessons.map((lesson) => lesson.duration), ['10:00', '1:02:03']);
  assert.equal(section.lessons[0].url, 'https://www.youtube.com/watch?v=vid-a');
  assert.equal(section.lessons[0].thumbnails.default, 'https://i.ytimg.com/vi/vid-a/default.jpg');
});

test('a missing playlist yields an empty section instead of crashing', () => {
  const course = buildCourse(config, { playlists: new Map(), durations: new Map() });
  assert.deepEqual(course.stages[0].sections[0].lessons, []);
});

test('flattenLessons produces one database row per lesson', () => {
  const playlists = new Map([['PLtestplaylist01', [
    item({ videoId: 'vid-a', title: 'Lesson A', publishedAt: '2026-01-01T00:00:00Z', position: 0 }),
  ]]]);
  const course = buildCourse(config, { playlists, durations: new Map([['vid-a', 90]]) });
  const rows = flattenLessons(course);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    lesson_id: 'grade-7-algebra-1',
    stage_id: 'grade-7',
    section_id: 'grade-7-algebra',
    video_id: 'vid-a',
    title: 'Lesson A',
    position: 0,
    duration_seconds: 90,
  });
});

test('normalizeConfig rejects a section without a playlist', () => {
  assert.throws(() => normalizeConfig({ stages: [{ id: 'g', title: 'G', sections: [{ title: 'S' }] }] }), /playlist/);
  assert.throws(() => normalizeConfig({ stages: [] }), /non-empty/);
  assert.throws(() => normalizeConfig({}), /non-empty/);
});
