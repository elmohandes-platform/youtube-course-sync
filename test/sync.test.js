// End to end run with a fake network: real config parsing, real build, real
// request shapes. No API key and no database needed.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runSync } from '../src/sync.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
}

function emptyResponse(status = 201) {
  return { ok: true, status, json: async () => null, text: async () => '' };
}

function playlistItem(videoId, title, publishedAt, position) {
  return {
    snippet: { title, publishedAt, position, resourceId: { videoId }, thumbnails: { default: { url: `https://i.ytimg.com/vi/${videoId}/default.jpg` } } },
    status: { privacyStatus: 'public' },
  };
}

function createFakeFetch(calls) {
  return async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? 'GET', body: init.body });

    if (url.includes('/playlistItems')) {
      const pageToken = new URL(url).searchParams.get('pageToken');
      if (!pageToken) {
        return jsonResponse({
          items: [
            playlistItem('vid-b', 'Unit 1: Lesson B', '2026-01-02T00:00:00Z', 1),
            playlistItem('vid-a', 'Unit 1: Lesson A', '2026-01-01T00:00:00Z', 0),
          ],
          nextPageToken: 'page-2',
        });
      }
      return jsonResponse({ items: [playlistItem('vid-c', 'Lesson C', '2026-01-03T00:00:00Z', 2)] });
    }

    if (url.includes('/videos')) {
      return jsonResponse({
        items: [
          { id: 'vid-a', contentDetails: { duration: 'PT10M' } },
          { id: 'vid-b', contentDetails: { duration: 'PT1H2M3S' } },
          { id: 'vid-c', contentDetails: { duration: 'PT45S' } },
        ],
      });
    }

    if (url.includes('/rest/v1/lessons')) return emptyResponse();

    throw new Error(`unexpected request: ${url}`);
  };
}

test('a full run writes data.json and upserts the table', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'youtube-course-sync-'));
  const configPath = join(dir, 'config.json');
  const outPath = join(dir, 'data.json');

  await writeFile(configPath, JSON.stringify({
    strip_title_prefixes: ['Unit 1:'],
    stages: [{
      id: 'grade-7',
      title: 'Grade 7',
      sections: [{ title: 'Algebra', playlist: 'https://www.youtube.com/playlist?list=PLtestplaylist01' }],
    }],
  }));

  const calls = [];
  const { summary } = await runSync({
    configPath,
    outPath,
    fetchImpl: createFakeFetch(calls),
    env: {
      YOUTUBE_API_KEY: 'test-key',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    },
  });

  assert.deepEqual(
    { stages: summary.stages, sections: summary.sections, lessons: summary.lessons, pushed: summary.pushed },
    { stages: 1, sections: 1, lessons: 3, pushed: 3 },
  );

  const data = JSON.parse(await readFile(outPath, 'utf8'));
  const lessons = data.stages[0].sections[0].lessons;
  assert.deepEqual(lessons.map((lesson) => lesson.video_id), ['vid-a', 'vid-b', 'vid-c']);
  assert.deepEqual(lessons.map((lesson) => lesson.id), ['grade-7-algebra-1', 'grade-7-algebra-2', 'grade-7-algebra-3']);
  assert.deepEqual(lessons.map((lesson) => lesson.duration), ['10:00', '1:02:03', '0:45']);
  assert.equal(lessons[0].title, 'Lesson A');

  const playlistCalls = calls.filter((call) => call.url.includes('/playlistItems'));
  assert.equal(playlistCalls.length, 2, 'follows nextPageToken');
  assert.ok(playlistCalls[0].url.includes('playlistId=PLtestplaylist01'), 'reads the id out of the URL');
  assert.ok(playlistCalls.every((call) => call.url.includes('key=test-key')));

  const upsert = calls.find((call) => call.url.includes('/rest/v1/lessons'));
  assert.equal(upsert.method, 'POST');
  assert.ok(upsert.url.includes('on_conflict=lesson_id'));
  const rows = JSON.parse(upsert.body);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], {
    lesson_id: 'grade-7-algebra-2',
    stage_id: 'grade-7',
    section_id: 'grade-7-algebra',
    video_id: 'vid-b',
    title: 'Lesson B',
    position: 1,
    duration_seconds: 3723,
  });
});

test('without Supabase credentials nothing is pushed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'youtube-course-sync-'));
  const configPath = join(dir, 'config.json');
  await writeFile(configPath, JSON.stringify({
    stages: [{ id: 'g', title: 'G', sections: [{ title: 'S', playlist: 'PLtestplaylist01' }] }],
  }));

  const calls = [];
  const { summary } = await runSync({
    configPath,
    outPath: join(dir, 'data.json'),
    fetchImpl: createFakeFetch(calls),
    env: { YOUTUBE_API_KEY: 'test-key' },
  });

  assert.equal(summary.pushed, 0);
  assert.equal(calls.filter((call) => call.url.includes('/rest/v1/')).length, 0);
});

test('a missing API key fails with a readable message', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'youtube-course-sync-'));
  const configPath = join(dir, 'config.json');
  await writeFile(configPath, JSON.stringify({
    stages: [{ id: 'g', title: 'G', sections: [{ title: 'S', playlist: 'PLtestplaylist01' }] }],
  }));

  await assert.rejects(
    runSync({ configPath, outPath: join(dir, 'data.json'), fetchImpl: async () => jsonResponse({}), env: {} }),
    /YOUTUBE_API_KEY/,
  );
});
