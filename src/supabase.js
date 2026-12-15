// Optional step: mirror the lesson list into a Supabase table over the REST
// API, so a lesson page can look up a video id by lesson id.
// Use the service role key: it bypasses row level security. Keep it in .env or
// in CI secrets, never in the repo.
import { chunk } from './util.js';

export class SupabaseError extends Error {}

function quoted(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

export function createSupabase({ url, serviceRoleKey, table = 'lessons', fetchImpl = fetch }) {
  if (!url || !serviceRoleKey) throw new SupabaseError('missing Supabase URL or service role key');
  const base = String(url).replace(/\/+$/, '');
  const authHeaders = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
    'content-type': 'application/json',
  };

  async function request(path, init = {}) {
    const response = await fetchImpl(`${base}${path}`, {
      ...init,
      headers: { ...authHeaders, ...(init.headers ?? {}) },
    });
    const text = await response.text();
    if (!response.ok) {
      throw new SupabaseError(`${init.method ?? 'GET'} ${path} failed: ${response.status} ${text.slice(0, 300)}`);
    }
    return text ? JSON.parse(text) : null;
  }

  return {
    // Upsert on lesson_id, so re-runs update instead of duplicating.
    async upsertLessons(rows) {
      let sent = 0;
      for (const part of chunk(rows, 500)) {
        await request(`/rest/v1/${table}?on_conflict=lesson_id`, {
          method: 'POST',
          headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(part),
        });
        sent += part.length;
      }
      return sent;
    },

    async listLessonIds(stageIds) {
      const ids = [];
      const pageSize = 1000;
      const filter = stageIds.length ? `&stage_id=in.(${stageIds.map(quoted).join(',')})` : '';
      for (let offset = 0; ; offset += pageSize) {
        const rows = await request(`/rest/v1/${table}?select=lesson_id${filter}&order=lesson_id.asc`, {
          headers: { range: `${offset}-${offset + pageSize - 1}` },
        });
        for (const row of rows ?? []) ids.push(row.lesson_id);
        if (!rows || rows.length < pageSize) break;
      }
      return ids;
    },

    async deleteLessons(lessonIds) {
      let deleted = 0;
      for (const part of chunk(lessonIds, 100)) {
        await request(`/rest/v1/${table}?lesson_id=in.(${part.map(quoted).join(',')})`, { method: 'DELETE' });
        deleted += part.length;
      }
      return deleted;
    },

    // Rows whose lesson left every playlist. Only opt-in: it deletes data.
    async pruneMissing(stageIds, keepIds) {
      const keep = new Set(keepIds);
      const stale = (await this.listLessonIds(stageIds)).filter((id) => !keep.has(id));
      return stale.length === 0 ? 0 : this.deleteLessons(stale);
    },
  };
}
