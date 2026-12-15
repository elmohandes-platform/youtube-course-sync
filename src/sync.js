// One sync run: config -> YouTube -> data.json -> optional Supabase table.
import { writeFile } from 'node:fs/promises';
import { loadConfig } from './config.js';
import { buildCourse, flattenLessons } from './lessons.js';
import { createSupabase } from './supabase.js';
import { createYouTube } from './youtube.js';

export class SyncError extends Error {}

export async function runSync(options = {}) {
  const {
    configPath = 'config.json',
    outPath = 'data.json',
    env = process.env,
    fetchImpl = fetch,
    pushDb = true,
    prune = false,
    log = () => {},
  } = options;

  const config = await loadConfig(configPath);
  const apiKey = env.YOUTUBE_API_KEY;
  if (!apiKey) throw new SyncError('YOUTUBE_API_KEY is not set (copy .env.example to .env and fill it in)');

  const youtube = createYouTube({ apiKey, fetchImpl, log });
  const playlists = new Map();
  for (const stage of config.stages) {
    for (const section of stage.sections) {
      if (playlists.has(section.playlist_id)) continue;
      log(`Reading playlist ${section.playlist_id} (${stage.title} / ${section.title})`);
      playlists.set(section.playlist_id, await youtube.listPlaylistItems(section.playlist_id));
    }
  }

  const videoIds = [...new Set(
    [...playlists.values()].flat().map((item) => item?.snippet?.resourceId?.videoId).filter(Boolean),
  )];
  const durations = videoIds.length ? await youtube.listDurations(videoIds) : new Map();

  const course = buildCourse(config, { playlists, durations });
  await writeFile(outPath, `${JSON.stringify(course, null, 2)}\n`, 'utf8');

  const lessons = flattenLessons(course);
  const summary = {
    stages: course.stages.length,
    sections: course.stages.reduce((total, stage) => total + stage.sections.length, 0),
    lessons: lessons.length,
    outPath,
    pushed: 0,
    deleted: 0,
  };

  if (pushDb && env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const supabase = createSupabase({
      url: env.SUPABASE_URL,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      table: env.SUPABASE_TABLE || 'lessons',
      fetchImpl,
    });
    summary.pushed = await supabase.upsertLessons(lessons);
    if (prune) {
      summary.deleted = await supabase.pruneMissing(course.stages.map((stage) => stage.id), lessons.map((row) => row.lesson_id));
    }
  } else if (prune) {
    log('--prune needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; skipping.');
  }

  return { course, lessons, summary };
}
