export const SAVE_DATABASE_NAME = 'exterminate-zombies';
export const SAVE_DATABASE_STORE = 'saves';
const JOURNAL_KEY = 'ez:database-pending';
type Entries = Record<string, string | null>;

function readJournal(): Entries {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(JOURNAL_KEY) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, entry]) => typeof entry === 'string' || entry === null)) as Entries;
  } catch { return {}; }
}

function writeJournal(entries: Entries): void {
  try {
    if (Object.keys(entries).length) window.localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries));
    else window.localStorage.removeItem(JOURNAL_KEY);
  } catch { }
}

export class BrowserSaveDatabase {
  private database: IDBDatabase | null = null;
  private pending = new Map<string, string | null>();
  private writes: Promise<boolean> = Promise.resolve(true);
  private scheduled = false;
  private status: 'opening' | 'indexeddb' | 'fallback' = 'fallback';

  async initialize(legacy: Entries): Promise<Entries> {
    const journal = { ...readJournal(), ...Object.fromEntries(this.pending) };
    this.status = 'opening';
    try {
      if (typeof indexedDB === 'undefined') {
        this.status = 'fallback';
        return { ...legacy, ...journal };
      }
      this.database = await this.open();
      this.database.onversionchange = () => {
        this.database?.close();
        this.database = null;
        this.status = 'fallback';
      };
      const saved = await this.readAll();
      const combined = { ...legacy, ...saved, ...journal, ...Object.fromEntries(this.pending) };
      for (const [key, value] of Object.entries(combined)) if (!(key in saved) || saved[key] !== value) this.pending.set(key, value);
      this.status = 'indexeddb';
      await this.flush();
      return combined;
    } catch {
      this.database?.close();
      this.database = null;
      this.status = 'fallback';
      return { ...legacy, ...journal, ...Object.fromEntries(this.pending) };
    }
  }

  getStatus(): 'opening' | 'indexeddb' | 'fallback' { return this.status; }

  write(key: string, value: string | null): void {
    this.pending.set(key, value);
    writeJournal({ ...readJournal(), [key]: value });
    if (!this.database || this.scheduled) return;
    this.scheduled = true;
    void Promise.resolve().then(() => {
      this.scheduled = false;
      return this.flush();
    });
  }

  flush(): Promise<boolean> {
    if (!this.database) return Promise.resolve(false);
    if (this.pending.size === 0) return this.writes;
    const batch = new Map(this.pending);
    this.pending.clear();
    this.writes = this.writes.then(async () => {
      if (!this.database) return false;
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = this.database!.transaction(SAVE_DATABASE_STORE, 'readwrite');
          const store = transaction.objectStore(SAVE_DATABASE_STORE);
          for (const [key, value] of batch) store.put({ key, value });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        });
        const journal = readJournal();
        for (const [key, value] of batch) if (journal[key] === value && !this.pending.has(key)) delete journal[key];
        writeJournal(journal);
        return true;
      } catch {
        for (const [key, value] of batch) if (!this.pending.has(key)) this.pending.set(key, value);
        this.status = 'fallback';
        this.database?.close();
        this.database = null;
        return false;
      }
    });
    return this.writes;
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        settled = true;
        reject(new Error('Database opening timed out'));
      }, 3500);
      let request: IDBOpenDBRequest;
      try { request = indexedDB.open(SAVE_DATABASE_NAME, 1); }
      catch (error) { clearTimeout(timeout); settled = true; reject(error); return; }
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(SAVE_DATABASE_STORE)) request.result.createObjectStore(SAVE_DATABASE_STORE, { keyPath: 'key' });
      };
      request.onsuccess = () => {
        clearTimeout(timeout);
        if (settled) { request.result.close(); return; }
        settled = true;
        resolve(request.result);
      };
      request.onerror = () => {
        clearTimeout(timeout);
        settled = true;
        reject(request.error);
      };
    });
  }

  private readAll(): Promise<Entries> {
    return new Promise((resolve, reject) => {
      const entries: Entries = Object.create(null) as Entries;
      const transaction = this.database!.transaction(SAVE_DATABASE_STORE, 'readonly');
      const request = transaction.objectStore(SAVE_DATABASE_STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const entry = cursor.value as { key?: unknown; value?: unknown };
        if (typeof entry.key === 'string' && (typeof entry.value === 'string' || entry.value === null)) entries[entry.key] = entry.value;
        cursor.continue();
      };
      transaction.oncomplete = () => resolve(entries);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}
