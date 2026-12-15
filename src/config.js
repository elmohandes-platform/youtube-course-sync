// Reads config.json and turns it into the shape the sync steps expect.
import { readFile } from 'node:fs/promises';
import { extractPlaylistId, slugify } from './util.js';

export class ConfigError extends Error {}

export function normalizeConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ConfigError('config must be a JSON object');
  }
  if (!Array.isArray(raw.stages) || raw.stages.length === 0) {
    throw new ConfigError('config.stages must be a non-empty array');
  }

  const stageIds = new Set();
  const sectionIds = new Set();

  const stages = raw.stages.map((stage, stageIndex) => {
    const stageId = slugify(stage.id ?? stage.title, `stage-${stageIndex + 1}`);
    if (stageIds.has(stageId)) throw new ConfigError(`duplicate stage id "${stageId}"`);
    stageIds.add(stageId);

    if (!Array.isArray(stage.sections) || stage.sections.length === 0) {
      throw new ConfigError(`stage "${stageId}" needs at least one section`);
    }

    const sections = stage.sections.map((section, sectionIndex) => {
      const playlistId = extractPlaylistId(section.playlist);
      if (!playlistId) {
        throw new ConfigError(`stage "${stageId}", section ${sectionIndex + 1}: no valid playlist id or URL`);
      }
      const sectionTitle = String(section.title ?? section.name ?? `Section ${sectionIndex + 1}`).trim();
      // Titles in scripts without latin letters slug to "", so number those.
      const slug = slugify(section.title ?? section.name, '') || `section-${sectionIndex + 1}`;
      const sectionId = `${stageId}-${slug}`;
      if (sectionIds.has(sectionId)) throw new ConfigError(`duplicate section id "${sectionId}"`);
      sectionIds.add(sectionId);
      return { id: sectionId, title: sectionTitle, playlist_id: playlistId };
    });

    return {
      id: stageId,
      title: String(stage.title ?? stage.id ?? stageId).trim(),
      ...(stage.group ? { group: String(stage.group).trim() } : {}),
      sections,
    };
  });

  return {
    strip_title_prefixes: Array.isArray(raw.strip_title_prefixes) ? raw.strip_title_prefixes.map(String) : [],
    stages,
  };
}

export async function loadConfig(path) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new ConfigError(`cannot read ${path}: ${error.message}`);
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`${path} is not valid JSON: ${error.message}`);
  }
  return normalizeConfig(raw);
}
