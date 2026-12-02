import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const source = path.resolve(process.argv[2]);
const candidate = path.resolve(process.argv[3]);
const raw = fs.readFileSync(source, 'utf8');

let depth = 0;
let inString = false;
let escape = false;
let started = false;
let end = -1;

for (let index = 0; index < raw.length; index += 1) {
  const character = raw[index];
  if (!started) {
    if (/\s/.test(character)) continue;
    if (character !== '{') throw new Error(`Root is not an object at character ${index}.`);
    started = true;
    depth = 1;
    continue;
  }
  if (inString) {
    if (escape) escape = false;
    else if (character === '\\') escape = true;
    else if (character === '"') inString = false;
    continue;
  }
  if (character === '"') inString = true;
  else if (character === '{' || character === '[') depth += 1;
  else if (character === '}' || character === ']') {
    depth -= 1;
    if (depth === 0) {
      end = index;
      break;
    }
    if (depth < 0) throw new Error(`Negative nesting depth at character ${index}.`);
  }
}

if (end < 0 || depth !== 0 || inString) throw new Error('No complete root JSON document was found.');

const prefix = raw.slice(0, end + 1);
const suffix = raw.slice(end + 1);
const parsed = JSON.parse(prefix);
const collectionIds = {
  episodes: 'episodeId',
  events: 'eventId',
  decisions: 'decisionId',
  effectiveness: 'effectivenessId',
  knowledgeItems: 'knowledgeId',
};
const summary = {};

for (const [key, idKey] of Object.entries(collectionIds)) {
  const list = Array.isArray(parsed[key]) ? parsed[key] : [];
  const values = list.map((item) => item?.[idKey] ?? null);
  const present = values.filter(Boolean);
  summary[key] = {
    count: list.length,
    firstId: values[0] ?? null,
    lastId: values.at(-1) ?? null,
    idListSha256: crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex'),
    nullIds: values.length - present.length,
    duplicateIds: present.length - new Set(present).size,
  };
}

const episodeIds = new Set((parsed.episodes || []).map((item) => item.episodeId));
summary.references = {
  eventsWithMissingEpisode: (parsed.events || []).filter((item) => item.episodeId && !episodeIds.has(item.episodeId)).length,
  decisionsWithMissingEpisode: (parsed.decisions || []).filter((item) => item.episodeId && !episodeIds.has(item.episodeId)).length,
  effectivenessWithMissingEpisode: (parsed.effectiveness || []).filter((item) => item.episodeId && !episodeIds.has(item.episodeId)).length,
  knowledgeWithMissingEpisode: (parsed.knowledgeItems || []).filter((item) => item.episodeId && !episodeIds.has(item.episodeId)).length,
};

fs.writeFileSync(candidate, `${prefix}\n`, { encoding: 'utf8', flag: 'wx' });
const candidateBytes = fs.readFileSync(candidate);
JSON.parse(candidateBytes.toString('utf8'));

console.log(JSON.stringify({
  source,
  sourceBytes: Buffer.byteLength(raw),
  rootEndCharacterIndex: end,
  rootDocumentBytes: Buffer.byteLength(prefix),
  suffixCharacters: suffix.length,
  suffixBytes: Buffer.byteLength(suffix),
  suffixSha256: crypto.createHash('sha256').update(suffix).digest('hex'),
  suffixJson: JSON.stringify(suffix),
  candidate,
  candidateBytes: candidateBytes.length,
  candidateSha256: crypto.createHash('sha256').update(candidateBytes).digest('hex'),
  rootSha256: crypto.createHash('sha256').update(prefix).digest('hex'),
  summary,
}, null, 2));
