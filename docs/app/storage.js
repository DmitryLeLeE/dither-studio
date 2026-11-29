/* Dither Studio Web — локальное хранилище проектов и автосейвов.
 *
 * IndexedDB держит байты .dstudio и миниатюры; localStorage — только настройки
 * и небольшие списки (избранное, недавние эффекты, пользовательские пресеты).
 * Ничего не уходит в сеть. При недоступном IndexedDB методы возвращают null,
 * и приложение честно сообщает, что проект не сохранится между сессиями.
 */
(function (root) {
  'use strict';

  const DB_NAME = 'ditherstudio-web';
  const DB_VERSION = 1;
  const STORE_PROJECTS = 'projects';
  const STORE_AUTOSAVE = 'autosave';
  const SETTINGS_PREFIX = 'dither.';

  let dbPromise = null;
  let available = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        available = false;
        resolve(null);
        return;
      }
      let request;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        available = false;
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const store = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
          store.createIndex('updated', 'updated');
        }
        if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) {
          db.createObjectStore(STORE_AUTOSAVE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        available = true;
        resolve(request.result);
      };
      request.onerror = () => {
        available = false;
        resolve(null);
      };
    });
    return dbPromise;
  }

  function requestPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
    });
  }

  async function withStore(name, mode, action) {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      let tx;
      try {
        tx = db.transaction(name, mode);
      } catch (error) {
        resolve(null);
        return;
      }
      const store = tx.objectStore(name);
      let result = null;
      try {
        result = action(store);
      } catch (error) {
        result = null;
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  }

  function toArrayBuffer(value) {
    if (!value) return null;
    if (value instanceof ArrayBuffer) return value;
    if (value.buffer instanceof ArrayBuffer) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
    return null;
  }

  const DSSTORE = {
    get available() {
      return available;
    },

    async init() {
      await openDb();
      return available;
    },

    async putProject(record) {
      const payload = Object.assign({}, record, {
        bytes: toArrayBuffer(record.bytes),
        thumbnail: toArrayBuffer(record.thumbnail),
        updated: Date.now()
      });
      const ok = await withStore(STORE_PROJECTS, 'readwrite', (store) => {
        store.put(payload);
        return true;
      });
      return Boolean(ok);
    },

    async listProjects(limit) {
      const db = await openDb();
      if (!db) return [];
      return new Promise((resolve) => {
        let tx;
        try {
          tx = db.transaction(STORE_PROJECTS, 'readonly');
        } catch (error) {
          resolve([]);
          return;
        }
        const store = tx.objectStore(STORE_PROJECTS);
        const rows = [];
        const request = store.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            rows.sort((a, b) => (b.updated || 0) - (a.updated || 0));
            resolve(rows.slice(0, limit || 12));
            return;
          }
          const value = cursor.value || {};
          rows.push({
            id: value.id,
            name: value.name,
            created: value.created,
            updated: value.updated,
            sourceName: value.sourceName,
            width: value.width,
            height: value.height,
            steps: value.steps,
            thumbnail: value.thumbnail || null
          });
          cursor.continue();
        };
        request.onerror = () => resolve([]);
      });
    },

    async getProject(id) {
      const db = await openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        let tx;
        try {
          tx = db.transaction(STORE_PROJECTS, 'readonly');
        } catch (error) {
          resolve(null);
          return;
        }
        const request = tx.objectStore(STORE_PROJECTS).get(id);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      });
    },

    async deleteProject(id) {
      return Boolean(await withStore(STORE_PROJECTS, 'readwrite', (store) => {
        store.delete(id);
        return true;
      }));
    },

    async clearProjects() {
      return Boolean(await withStore(STORE_PROJECTS, 'readwrite', (store) => {
        store.clear();
        return true;
      }));
    },

    async putAutosave(record) {
      const payload = Object.assign({}, record, {
        id: 'latest',
        bytes: toArrayBuffer(record.bytes),
        thumbnail: toArrayBuffer(record.thumbnail),
        savedAt: Date.now()
      });
      const ok = await withStore(STORE_AUTOSAVE, 'readwrite', (store) => {
        store.put(payload);
        return true;
      });
      return Boolean(ok);
    },

    async getAutosave() {
      const db = await openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        let tx;
        try {
          tx = db.transaction(STORE_AUTOSAVE, 'readonly');
        } catch (error) {
          resolve(null);
          return;
        }
        const request = tx.objectStore(STORE_AUTOSAVE).get('latest');
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      });
    },

    async clearAutosave() {
      return Boolean(await withStore(STORE_AUTOSAVE, 'readwrite', (store) => {
        store.delete('latest');
        return true;
      }));
    },

    /* --- настройки и небольшие списки (localStorage) ---------------------- */
    readJson(key, fallback) {
      try {
        const raw = root.localStorage.getItem(SETTINGS_PREFIX + key);
        if (!raw) return fallback;
        return JSON.parse(raw);
      } catch (error) {
        return fallback;
      }
    },

    writeJson(key, value) {
      try {
        root.localStorage.setItem(SETTINGS_PREFIX + key, JSON.stringify(value));
        return true;
      } catch (error) {
        return false;
      }
    },

    remove(key) {
      try {
        root.localStorage.removeItem(SETTINGS_PREFIX + key);
      } catch (error) {
        /* приватный режим */
      }
    }
  };

  root.DSSTORE = DSSTORE;
})(typeof self !== 'undefined' ? self : this);
