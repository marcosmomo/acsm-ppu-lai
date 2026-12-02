import { sha256 } from './model.js';
import { OperationalMessageValidationError, normalizeOperationalMessage } from './operational-mapper.js';

const rawText = (payload) => Buffer.isBuffer(payload)
  ? payload.toString('utf8')
  : typeof payload === 'string' ? payload : JSON.stringify(payload);

export class OperationalIngestion {
  constructor({ repository, spool, maxEvidenceAgeMS = 15000, onError = () => {} }) {
    this.repository = repository;
    this.spool = spool;
    this.maxEvidenceAgeMS = maxEvidenceAgeMS;
    this.onError = onError;
    this.draining = null;
  }

  async accept({ topic, payload, receivedAt = new Date(), qos = null, retain = false }) {
    const entry = { topic, payload: rawText(payload), receivedAt: new Date(receivedAt).toISOString(), qos, retain };
    try {
      const document = normalizeOperationalMessage(entry, { maxEvidenceAgeMS: this.maxEvidenceAgeMS });
      entry.dedupeKey = document.dedupeKey;
      await this.spool.enqueue(entry); // fsync completes before the MQTT acknowledgement callback.
      void this.drain();
      return { accepted: true, dedupeKey: entry.dedupeKey };
    } catch (error) {
      if (!(error instanceof OperationalMessageValidationError)) throw error;
      entry.dedupeKey = sha256(`${topic}\n${entry.receivedAt}\n${entry.payload}`);
      await this.spool.reject(entry, error.errors); // Invalid input is durably quarantined before ack.
      return { accepted: false, errors: error.errors };
    }
  }

  async drain() {
    if (this.draining) return this.draining;
    this.draining = this.#drain().finally(() => { this.draining = null; });
    return this.draining;
  }

  async #drain() {
    const pending = await this.spool.load();
    for (const entry of pending) {
      try {
        const document = normalizeOperationalMessage(entry, { maxEvidenceAgeMS: this.maxEvidenceAgeMS });
        if (document.dedupeKey !== entry.dedupeKey) throw new Error('Spool identity changed during recovery.');
        await this.repository.insertOperational(document);
        await this.spool.acknowledge(entry.dedupeKey);
      } catch (error) {
        this.onError(error);
        break;
      }
    }
  }
}
