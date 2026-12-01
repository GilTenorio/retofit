import { Injectable } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';

/** Operación pendiente de sincronizar (fase 8). */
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

  /**
   * Lectura sin conexión: pide el dato al servidor y lo guarda; si no hay red, devuelve la última copia.
   * Otros errores (permisos, datos inválidos) se propagan aunque exista copia.
   */
  async fresh<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    try {
      const value = await fetcher();
      void this.setCached(key, value);
      return value;
    } catch (e) {
      if (isNetworkError(e)) {
        const cached = await this.getCached<T>(key);
        if (cached !== null) return cached;
      }
      throw e;
    }
  }

  async setCached(key: string, value: unknown): Promise<void> {
    try {
      await (await this.db()).put('cache', { key, value, savedAt: new Date().toISOString() });
    } catch {
      // El almacenamiento local es opcional (modo privado, cuota llena): la app sigue funcionando.
    }
  }

  /** Cola de operaciones hechas sin conexión (fase 8: registros de peso). */
  async addPending(op: PendingOperation): Promise<void> {
    await (await this.db()).put('pending', op);
  }

  async listPending(): Promise<PendingOperation[]> {
    try {
      const all = await (await this.db()).getAll('pending');
      return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch {
      return [];
    }
  }

  async removePending(id: string): Promise<void> {
    try {
      await (await this.db()).delete('pending', id);
    } catch {
      // Si no se pudo borrar, se reintenta y el servidor descarta el duplicado (client_id).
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

/** ¿El error es por falta de red (no por permisos ni validación)? */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = String((e as { message?: unknown } | null)?.message ?? e ?? '').toLowerCase();
  return message.includes('failed to fetch') || message.includes('network') || message.includes('load failed') || message.includes('fetch');
}
