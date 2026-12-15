// The two YouTube Data API calls this tool needs.
// playlistItems.list: https://developers.google.com/youtube/v3/docs/playlistItems/list
// videos.list:        https://developers.google.com/youtube/v3/docs/videos/list
// A plain API key is enough for public and unlisted playlists. Private ones need OAuth.
import { chunk, parseDuration } from './util.js';

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const MAX_RESULTS = 50;

export class YouTubeError extends Error {}

export function createYouTube({ apiKey, fetchImpl = fetch, log = () => {} }) {
  if (!apiKey) throw new YouTubeError('missing YouTube API key');

  async function get(path, params) {
    const url = new URL(`${API_BASE}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    url.searchParams.set('key', apiKey);

    const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = body?.error?.errors?.[0]?.reason;
      const message = body?.error?.message ?? `HTTP ${response.status}`;
      throw new YouTubeError(`${path} failed: ${message}${reason ? ` (${reason})` : ''}`);
    }
    return body;
  }

  return {
    // Every item in one playlist, following nextPageToken to the end.
    async listPlaylistItems(playlistId) {
      const items = [];
      let pageToken = '';
      do {
        const page = await get('playlistItems', {
          part: 'snippet,status',
          playlistId,
          maxResults: MAX_RESULTS,
          ...(pageToken ? { pageToken } : {}),
        });
        items.push(...(page.items ?? []));
        pageToken = page.nextPageToken ?? '';
        log(`    ${playlistId}: ${items.length} items`);
      } while (pageToken);
      return items;
    },

    // videoId -> length in seconds. playlistItems does not include lengths,
    // so ask videos.list once per 50 ids.
    async listDurations(videoIds) {
      const durations = new Map();
      for (const ids of chunk(videoIds, MAX_RESULTS)) {
        const page = await get('videos', { part: 'contentDetails', id: ids.join(',') });
        for (const video of page.items ?? []) {
          const seconds = parseDuration(video.contentDetails?.duration);
          if (seconds !== null) durations.set(video.id, seconds);
        }
      }
      return durations;
    },
  };
}
