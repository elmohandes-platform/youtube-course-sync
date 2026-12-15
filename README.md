# youtube-course-sync

Turn a set of YouTube playlists into one static course file: stages, sections, and lessons with stable ids, durations, and thumbnails. Optionally mirror the lesson list into a Supabase table so a lesson page can look up its video id.

No dependencies, no build step. Node 20 or newer.

## What it does

1. Reads `config.json`, which maps stages and sections to YouTube playlist ids.
2. Fetches every playlist with the YouTube Data API, follows pagination, and drops videos that were deleted or made private.
3. Writes `data.json`: stages -> sections -> lessons, oldest video first, each with an id, video id, title, duration, and thumbnails.
4. If Supabase credentials are set, upserts one row per lesson (`lesson_id`, `stage_id`, `section_id`, `video_id`, title, position, duration) into a table you own, so a page can look up a video by lesson id.

A GitHub Actions workflow is included, so the file can refresh on a schedule without anyone running anything.

## Quick start

```bash
git clone https://github.com/YOUR-USER/youtube-course-sync.git
cd youtube-course-sync
cp config.example.json config.json   # put your playlist ids in here
cp .env.example .env                 # put your API key in here
npm run sync
```

`data.json` is written next to `config.json`. Nothing else is touched, and the database step stays off unless you configure it.

### Getting a YouTube API key

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **YouTube Data API v3**.
3. Create an API key under *APIs & Services > Credentials* and restrict it to that API.

The default quota is 10,000 units per day. One `playlistItems.list` or `videos.list` call costs 1 unit, and a run makes about `playlists + videos / 50` calls, so a normal course syncs many times a day for free.

## config.json

```json
{
  "stages": [
    {
      "id": "grade-7",
      "title": "Grade 7",
      "group": "Middle school",
      "sections": [
        { "title": "Algebra", "playlist": "https://www.youtube.com/playlist?list=PLxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" },
        { "title": "Geometry", "playlist": "PLyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy" }
      ]
    }
  ],
  "strip_title_prefixes": ["Unit 1:", "Unit 2:"]
}
```

| Field | Meaning |
| --- | --- |
| `stages[].id` | Short slug used in lesson ids. Optional; made from the title when missing. |
| `stages[].title` | Shown to readers. |
| `stages[].group` | Optional grouping above the stage, for example a school level. |
| `stages[].sections[].title` | Section name inside the stage. |
| `stages[].sections[].playlist` | Playlist id, or any YouTube URL that contains `list=`. |
| `strip_title_prefixes` | Optional list of prefixes removed from video titles, case-insensitive. |

Lesson ids look like `grade-7-algebra-3`: the section id plus the lesson's position in that section. Keep the section titles stable if you store progress against those ids.

## data.json

```json
{
  "generated_at": "2026-12-15T09:00:00.000Z",
  "stages": [
    {
      "id": "grade-7",
      "title": "Grade 7",
      "group": "Middle school",
      "sections": [
        {
          "id": "grade-7-algebra",
          "title": "Algebra",
          "playlist_id": "PLxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
          "lessons": [
            {
              "id": "grade-7-algebra-1",
              "index": 1,
              "video_id": "dQw4w9WgXcQ",
              "title": "Fractions",
              "duration_seconds": 754,
              "duration": "12:34",
              "position": 0,
              "published_at": "2026-11-02T18:20:11Z",
              "thumbnails": { "default": "https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg" },
              "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            }
          ]
        }
      ]
    }
  ]
}
```

Because it is a plain static file, any static host can serve it and any front end can fetch it. A video id is public information: anyone who opens the file can watch the videos.

## Environment variables

| Variable | Required | Meaning |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | yes | YouTube Data API v3 key. |
| `SUPABASE_URL` | no | Project URL. Setting this and the next one turns on the table sync. |
| `SUPABASE_SERVICE_ROLE_KEY` | no | Service role key. It bypasses row level security, so keep it out of client code. |
| `SUPABASE_TABLE` | no | Table name, default `lessons`. |

`.env` is gitignored. In CI, put these in repository secrets.

## Optional: Supabase sync

1. Run `supabase/schema.sql` once in the Supabase SQL editor.
2. Fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
3. Run `npm run sync` again.

Rows are upserted on `lesson_id`, so repeated runs update instead of duplicating. `node src/cli.js --prune` also deletes rows whose lesson is no longer in any playlist; it is opt-in because it deletes data.

## Running on a schedule

`.github/workflows/sync.yml` runs every 6 hours and on demand:

1. `npm test`
2. `node src/cli.js`
3. commits `data.json` if it changed

Add `YOUTUBE_API_KEY` as a repository secret. Add the two Supabase secrets only if you want the database step in CI. No other setup is needed. Until the key exists the workflow runs, prints a reminder, and exits cleanly instead of failing.

## Notes and limits

- **Public and unlisted playlists** work with a plain API key. **Private** playlists need an OAuth token; this tool does not do that.
- A video removed from a playlist disappears from `data.json` on the next run, and the lessons after it move up by one id. If you store user progress by lesson id, that shift is worth knowing.
- `videos.list` is what provides durations. Playlist items alone do not include them.
- The API key is sent as a query parameter, as the API requires. Do not log full request URLs in production.

## Tests

```bash
npm test
```

The suite runs on `node:test` with no network: the sync test stubs `fetch` and checks pagination, ordering, durations, and the exact rows sent to Supabase.

## License

MIT. See [LICENSE](LICENSE).

## بالعربي

أداة صغيرة تحوّل قوائم تشغيل يوتيوب إلى ملف واحد `data.json` فيه المراحل والأقسام والدروس، وكل درس فيه المعرّف ومدة الفيديو والصورة المصغرة. تشتغل من غير أي مكتبات خارجية.

الخطوات:

1. `cp config.example.json config.json` وحدد فيه القوائم.
2. `cp .env.example .env` وضع مفتاح YouTube Data API.
3. `npm run sync`

اختياري: لو ضفت بيانات Supabase في `.env` هتتزامن الدروس كصفوف في جدول `lessons` بعد تشغيل `supabase/schema.sql` مرة واحدة. وفيه workflow جاهز بيشغّل المزامنة كل ٦ ساعات ويحدّث `data.json` لوحده.

الترخيص MIT.
