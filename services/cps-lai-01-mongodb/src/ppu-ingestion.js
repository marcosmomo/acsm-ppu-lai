import { sha256 } from './model.js';
import { normalizePpuMessage, PpuEnvelopeError } from './ppu-mapper.js';

const rawText = (payload) => Buffer.isBuffer(payload) ? payload.toString('utf8') : typeof payload === 'string' ? payload : JSON.stringify(payload);

export class PpuIngestion {
  constructor({ repository, spool, onError = () => {} }) {
    this.repository = repository;
    this.spool = spool;
    this.onError = onError;
    this.draining = null;
  }

  async accept({ topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
    const entry = { topic, payload: rawText(payload), receivedAt: new Date(receivedAt).toISOString(), qos, retain };
    try {
      const document = normalizePpuMessage(entry);
      entry.dedupeKey = `${document.eventId}:${document.eventHash}`;
      await this.spool.enqueue(entry);
      void this.drain();
      return { accepted: true, eventId: document.eventId };
    } catch (error) {
      if (!(error instanceof PpuEnvelopeError)) throw error;
      entry.dedupeKey = sha256(`${topic}\n${entry.payload}`);
      await this.spool.reject(entry, error.errors);
      return { accepted: false, errors: error.errors };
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
        const document = normalizePpuMessage(entry);
        if (`${document.eventId}:${document.eventHash}` !== entry.dedupeKey) throw new Error('PPU spool identity changed during recovery.');
        await this.repository.insertPpuEvent(document);
        await this.spool.acknowledge(entry.dedupeKey);
      } catch (error) {
        this.onError(error);
        break;
      }
    }
  }
}
