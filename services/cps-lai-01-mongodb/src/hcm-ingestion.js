import { sha256 } from './model.js';
import { HcmSnapshotError, mapHcmEpisode, mapHcmKnowledge } from './hcm-mapper.js';

export class HcmIngestion {
  constructor({ repository, spool, onError = () => {} }) { this.repository = repository; this.spool = spool; this.onError = onError; this.draining = null; }

  async accept(kind, snapshot, receivedAt = new Date()) {
    const entry = { kind, snapshot: structuredClone(snapshot), receivedAt: new Date(receivedAt).toISOString() };
    try {
      const mapped = this.map(entry);
      const id = kind === 'episode' ? mapped.document.episodeId : mapped.document.knowledgeId;
      entry.dedupeKey = `hcm:${kind}:${id}:r${mapped.document.revision}:${kind === 'episode' ? mapped.document.contentHash : mapped.document.metadataHash}`;
      await this.spool.enqueue(entry);
      await this.drain();
      return { accepted: true, id, revision: mapped.document.revision };
    } catch (error) {
      if (!(error instanceof HcmSnapshotError)) throw error;
      entry.dedupeKey = sha256(`${kind}\n${JSON.stringify(snapshot)}`);
      await this.spool.reject(entry, [error.code]);
      return { accepted: false, errors: [error.code] };
    }
  }

  map(entry) {
    if (entry.kind === 'episode') return mapHcmEpisode(entry.snapshot, entry.receivedAt);
    if (entry.kind === 'knowledge') return mapHcmKnowledge(entry.snapshot, entry.receivedAt);
    throw new HcmSnapshotError('unsupported_snapshot_kind');
  }

  async drain() {
    if (this.draining) return this.draining;
    this.draining = this.#drain().finally(() => { this.draining = null; });
    return this.draining;
  }

  async #drain() {
    for (const entry of await this.spool.load()) {
      try {
        const { document, expectedRevision } = this.map(entry);
        if (entry.kind === 'episode') await this.repository.saveHcmEpisode(document, expectedRevision);
        else await this.repository.saveHcmKnowledge(document, expectedRevision);
        await this.spool.acknowledge(entry.dedupeKey);
      } catch (error) { this.onError(error); break; }
    }
  }

  async reconcile() { await this.drain(); return this.repository.inspectHcmConsistency(); }
}
