import { sha256 } from './model.js';
import { CognitiveEnvelopeError, normalizeCognitiveMessage } from './cognitive-mapper.js';

const rawText = (payload) => Buffer.isBuffer(payload) ? payload.toString('utf8') : typeof payload === 'string' ? payload : JSON.stringify(payload);

export class CognitiveIngestion {
  constructor({ repository, spool, onError = () => {} }) {
    this.repository = repository;
    this.spool = spool;
    this.onError = onError;
    this.draining = null;
  }

  async accept({ topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
    const entry = { topic, payload: rawText(payload), receivedAt: new Date(receivedAt).toISOString(), qos, retain };
    try {
      const document = normalizeCognitiveMessage(entry);
      entry.dedupeKey = `${document.knowledgeId}:${document.contentHash}`;
      await this.spool.enqueue(entry);
      void this.drain();
      return { accepted: true, knowledgeId: document.knowledgeId };
    } catch (error) {
      if (!(error instanceof CognitiveEnvelopeError)) throw error;
      entry.dedupeKey = sha256(`${topic}\n${entry.payload}`);
      await this.spool.reject(entry, [error.code]);
      return { accepted: false, errors: [error.code] };
    }
  }

  async drain() {
    if (this.draining) return this.draining;
    this.draining = this.#drain().finally(() => { this.draining = null; });
    return this.draining;
  }

  async #drain() {
    for (const entry of await this.spool.load()) {
      try {
        const document = normalizeCognitiveMessage(entry);
        if (`${document.knowledgeId}:${document.contentHash}` !== entry.dedupeKey) throw new Error('Cognitive spool identity changed during recovery.');
        await this.repository.insertCognitive(document);
        await this.spool.acknowledge(entry.dedupeKey);
      } catch (error) {
        this.onError(error);
        break;
      }
    }
  }
}
