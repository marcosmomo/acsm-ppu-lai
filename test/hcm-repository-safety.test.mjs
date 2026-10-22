import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';

const emptyStore = () => ({ episodes: [], events: [], decisions: [], effectiveness: [], knowledgeItems: [] });
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const importService = async (storePath) => {
  process.env.HCM_STORE_PATH = storePath;
  return import(`../services/memory/cognitiveEpisodicMemoryService.js?safety=${crypto.randomUUID()}`);
};

test('parse failure is explicit and cannot become an empty writable repository', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-parse-safety-'));
  const storePath = path.join(directory, 'hcm-store.json');
  fs.writeFileSync(storePath, '{"episodes":[]}{corrupt', 'utf8');
  const before = hash(storePath);
  const service = await importService(storePath);

  assert.throws(
    () => service.listEpisodes(),
    (error) => error.code === 'HCM_REPOSITORY_PARSE_FAILED' && error.status === 503
  );
  assert.throws(
    () => service.registerKnowledgeItem({ cpsId: 'cpslai1', originalKnowledge: { valid: true } }),
    (error) => error.code === 'HCM_REPOSITORY_PARSE_FAILED' && error.status === 503
  );
  assert.equal(hash(storePath), before);
});

test('writes replace the repository atomically and leave valid JSON without temporary files', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-atomic-safety-'));
  const storePath = path.join(directory, 'hcm-store.json');
  fs.writeFileSync(storePath, JSON.stringify(emptyStore()), 'utf8');
  const service = await importService(storePath);

  service.registerKnowledgeItem({ cpsId: 'cpslai1', source: 'test', originalKnowledge: { valid: true } });

  const stored = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  assert.equal(stored.knowledgeItems.length, 1);
  assert.deepEqual(fs.readdirSync(directory).filter((name) => name.endsWith('.tmp')), []);
});

test('a second process cannot write while another process owns the repository lease', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hcm-lease-safety-'));
  const storePath = path.join(directory, 'hcm-store.json');
  fs.writeFileSync(storePath, JSON.stringify(emptyStore()), 'utf8');
  const worker = spawn(process.execPath, ['test/fixtures/hcm-writer-lease-worker.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, HCM_STORE_PATH: storePath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Writer worker did not become ready.')), 10_000);
      worker.stdout.once('data', (chunk) => {
        clearTimeout(timer);
        assert.match(String(chunk), /READY/);
        resolve();
      });
      worker.once('error', reject);
    });
    const service = await importService(storePath);
    assert.throws(
      () => service.registerKnowledgeItem({ cpsId: 'cpslai1', source: 'test', originalKnowledge: { state: 'second-writer' } }),
      (error) => error.code === 'HCM_WRITER_ALREADY_ACTIVE' && error.status === 503
    );
    assert.equal(JSON.parse(fs.readFileSync(storePath, 'utf8')).knowledgeItems.length, 1);
  } finally {
    worker.kill();
  }
});
