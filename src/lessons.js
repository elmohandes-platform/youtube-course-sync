// Turns raw playlist items into the course structure written to data.json.
import { formatDuration, stripPrefixes } from './util.js';

const REMOVED_TITLES = new Set(['deleted video', 'private video']);

// Playlist items can point at videos that were removed, made private, or are
// no longer available. Those would render as dead cards, so drop them.
export function isUsableItem(item) {
  const snippet = item?.snippet ?? {};
  if (!snippet.resourceId?.videoId) return false;
  if (item.status?.privacyStatus === 'private') return false;
  const title = String(snippet.title ?? '').trim();
  if (!title) return false;
  return !REMOVED_TITLES.has(title.toLowerCase());
}

// Oldest first: publishedAt on a playlist item is when it was added.
export function sortByAddedAt(items) {
  return [...items].sort((a, b) => {
    const left = String(a.snippet?.publishedAt ?? '');
    const right = String(b.snippet?.publishedAt ?? '');
    return left.localeCompare(right) || (a.snippet?.position ?? 0) - (b.snippet?.position ?? 0);
  });
}

function pickThumbnails(thumbnails = {}) {
  const picked = {};
  for (const size of ['default', 'medium', 'high']) {
    const url = thumbnails?.[size]?.url;
    if (url) picked[size] = url;
  }
  return picked;
}

function toLesson(item, index, section, durations, prefixes) {
  const snippet = item.snippet;
  const videoId = snippet.resourceId.videoId;
  const seconds = durations.get(videoId) ?? null;
  return {
    id: `${section.id}-${index}`,
    index,
    video_id: videoId,
    title: stripPrefixes(snippet.title, prefixes),
    duration_seconds: seconds,
    duration: seconds === null ? null : formatDuration(seconds),
    position: snippet.position ?? index - 1,
    published_at: snippet.publishedAt ?? null,
    thumbnails: pickThumbnails(snippet.thumbnails),
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

export function buildCourse(config, { playlists, durations = new Map(), now = new Date() }) {
  const stages = config.stages.map((stage) => ({
    id: stage.id,
    title: stage.title,
    ...(stage.group ? { group: stage.group } : {}),
    sections: stage.sections.map((section) => {
      const items = sortByAddedAt((playlists.get(section.playlist_id) ?? []).filter(isUsableItem));
      return {
        id: section.id,
        title: section.title,
        playlist_id: section.playlist_id,
        lessons: items.map((item, index) => toLesson(item, index + 1, section, durations, config.strip_title_prefixes)),
      };
    }),
  }));

  return { generated_at: now.toISOString(), stages };
}

// One flat row per lesson, the shape the database table uses.
export function flattenLessons(course) {
  const rows = [];
  for (const stage of course.stages) {
    for (const section of stage.sections) {
      for (const lesson of section.lessons) {
        rows.push({
          lesson_id: lesson.id,
          stage_id: stage.id,
          section_id: section.id,
          video_id: lesson.video_id,
          title: lesson.title,
          position: lesson.position,
          duration_seconds: lesson.duration_seconds,
        });
      }
    }
  }
  return rows;
}
