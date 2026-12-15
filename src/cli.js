#!/usr/bin/env node
// Entry point: parse flags, load .env, run one sync.
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { ConfigError } from './config.js';
import { loadEnv } from './env.js';
import { SupabaseError } from './supabase.js';
import { runSync, SyncError } from './sync.js';
import { YouTubeError } from './youtube.js';

const USAGE = `youtube-course-sync

Reads a config file that maps stages and sections to YouTube playlist ids,
fetches every playlist with the YouTube Data API, and writes a static
data.json with the full course structure.

Usage:
  node src/cli.js [options]

Options:
  --config <path>  config file to read        (default: config.json)
  --out <path>     file to write              (default: data.json)
  --no-db          skip the optional Supabase sync
  --prune          delete Supabase rows whose lesson is gone from every playlist
  --quiet          only print the final summary
  -h, --help       show this message

Environment:
  YOUTUBE_API_KEY            required
  SUPABASE_URL               optional, turns on the database sync
  SUPABASE_SERVICE_ROLE_KEY  optional, needed with SUPABASE_URL
  SUPABASE_TABLE             optional, defaults to "lessons"
`;

export function parseArgs(argv) {
  const args = { configPath: 'config.json', outPath: 'data.json', pushDb: true, prune: false, quiet: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') args.help = true;
    else if (arg === '--no-db') args.pushDb = false;
    else if (arg === '--prune') args.prune = true;
    else if (arg === '--quiet') args.quiet = true;
    else if (arg === '--config' || arg === '--out') {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) throw new Error(`${arg} needs a path`);
      if (arg === '--config') args.configPath = value;
      else args.outPath = value;
      index += 1;
    } else {
      throw new Error(`unknown option "${arg}"`);
    }
  }
  return args;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return 0;
  }

  await loadEnv();
  const { summary } = await runSync({
    configPath: args.configPath,
    outPath: args.outPath,
    env,
    pushDb: args.pushDb,
    prune: args.prune,
    log: args.quiet ? () => {} : (...line) => console.log(...line),
  });

  console.log(`Wrote ${summary.outPath}: ${summary.stages} stages, ${summary.sections} sections, ${summary.lessons} lessons.`);
  if (summary.pushed) {
    const removed = summary.deleted ? `, removed ${summary.deleted} stale rows` : '';
    console.log(`Synced ${summary.pushed} rows to Supabase${removed}.`);
  }
  return 0;
}

const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    const known = error instanceof ConfigError || error instanceof SyncError
      || error instanceof YouTubeError || error instanceof SupabaseError;
    console.error(known ? `Error: ${error.message}` : error);
    process.exitCode = 1;
  });
}
