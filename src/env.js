// Minimal .env loader, so the tool works without extra packages.
// Real environment variables win over values from the file.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

export async function loadEnv(file = '.env') {
  if (!existsSync(file)) return;
  const text = await readFile(file, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const split = line.indexOf('=');
    if (split === -1) continue;
    const key = line.slice(0, split).trim();
    let value = line.slice(split + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (key && !(key in process.env)) process.env[key] = value;
  }
}
