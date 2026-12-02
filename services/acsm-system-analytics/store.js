import fs from 'node:fs/promises';
import path from 'node:path';

export class AtomicAnalyticsStore {
  constructor(file) { this.file = path.resolve(file); this.value = null; this.serial = Promise.resolve(); }
  async load() {
    try { this.value = JSON.parse(await fs.readFile(this.file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    return structuredClone(this.value);
  }
  save(value) {
    const operation = this.serial.then(async () => {
      const target = this.file;
      const temporary = `${target}.tmp`;
      await fs.mkdir(path.dirname(target), { recursive: true });
      const handle = await fs.open(temporary, 'w');
      try { await handle.writeFile(`${JSON.stringify(value)}\n`); await handle.sync(); }
      finally { await handle.close(); }
      await fs.rename(temporary, target);
      this.value = structuredClone(value);
    });
    this.serial = operation.catch(() => {});
    return operation;
  }
  current() { return structuredClone(this.value); }
}
