import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';

/** Operación pendiente de sincronizar (se usa a partir de la fase 8). */
export interface PendingOperation {
  id: string;
  kind: string;
  payload: unknown;
  createdAt: string;
}

interface RetoFitDb extends DBSchema {
  cache: { key: string; value: { key: string; value: unknown; savedAt: string } };
  pending: { key: string; value: PendingOperation };
}

const DB_NAME = 'retofit';
const DB_VERSION = 1;

/**
 * Almacenamiento local en IndexedDB: caché de lectura para modo sin conexión y cola de operaciones.
 * Todo se borra al cerrar sesión para no dejar datos de salud en el dispositivo.
 */
@Injectable({ providedIn: 'root' })
export class LocalDbService {
  private dbPromise: Promise<IDBPDatabase<RetoFitDb>> | null = null;

  private db(): Promise<IDBPDatabase<RetoFitDb>> {
    this.dbPromise ??= openDB<RetoFitDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('cache', { keyPath: 'key' });
        db.createObjectStore('pending', { keyPath: 'id' });
      },
    });
    return this.dbPromise;
  }

  async getCached<T>(key: string): Promise<T | null> {
    try {
      const row = await (await this.db()).get('cache', key);
      return (row?.value as T | undefined) ?? null;
    } catch {
      return null;
    }
  }

  async setCached(key: string, value: unknown): Promise<void> {
    try {
      await (await this.db()).put('cache', { key, value, savedAt: new Date().toISOString() });
    } catch {
      // El almacenamiento local es opcional (modo privado, cuota llena): la app sigue funcionando.
    }
  }

  async clearAll(): Promise<void> {
    try {
      const db = await this.db();
      await Promise.all([db.clear('cache'), db.clear('pending')]);
    } catch {
      // Ignorado: si no se pudo abrir, no hay nada que borrar.
    }
  }
}
