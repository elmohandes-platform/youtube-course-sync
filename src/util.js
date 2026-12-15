// Small helpers shared by the sync steps. No dependencies.

// "PT1H2M3S" -> 3723 seconds. Returns null for anything it cannot parse.
export function parseDuration(iso) {
  if (typeof iso !== 'string') return null;
  const match = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match) return null;
  const [, days, hours, minutes, seconds] = match;
  if (days === undefined && hours === undefined && minutes === undefined && seconds === undefined) return null;
  return Number(days ?? 0) * 86400
    + Number(hours ?? 0) * 3600
    + Number(minutes ?? 0) * 60
    + Math.round(Number(seconds ?? 0));
}

// 3723 -> "1:02:03", 754 -> "12:34", anything else -> null.
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

// Accepts a bare playlist id or any YouTube URL that carries one.
export function extractPlaylistId(input) {
  const value = String(input ?? '').trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{10,}$/.test(value)) return value;
  try {
    return new URL(value).searchParams.get('list');
  } catch {
    return null;
  }
}

// "Grade 7" -> "grade-7". Non-latin titles slug to "" and fall back.
export function slugify(text, fallback = 'section') {
  const slug = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

// Removes configured title prefixes such as "Unit 1:" (case-insensitive).
export function stripPrefixes(title, prefixes = []) {
  let result = String(title ?? '').trim();
  for (const prefix of prefixes) {
    const trimmed = String(prefix ?? '').trim();
    if (!trimmed) continue;
    if (result.toLowerCase().startsWith(trimmed.toLowerCase())) {
      result = result.slice(trimmed.length).replace(/^[\s:\-.|]+/, '').trim();
      break;
    }
  }
  return result;
}

export function chunk(items, size) {
  const parts = [];
  for (let index = 0; index < items.length; index += size) parts.push(items.slice(index, index + size));
  return parts;
}
