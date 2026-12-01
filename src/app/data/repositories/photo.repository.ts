import { Injectable, inject } from '@angular/core';
import { ProgressPhoto, Uuid } from '../../domain/entities';
import { SupabaseService } from '../../core/supabase/supabase.service';

const BUCKET = 'progress-photos';
/** Las URL firmadas duran 1 hora; se piden de nuevo cada vez que se abre la pantalla. */
const URL_TTL_SECONDS = 3600;

interface PhotoRow { id: string; storage_path: string; taken_at: string; local_day: string; note: string | null }

/**
 * Fotos de progreso privadas: archivo en progress-photos/<user_id>/<id>.jpg (Storage solo deja a su dueño)
 * y una fila en progress_photos (RLS: solo el dueño, ni el admin del reto).
 */
@Injectable({ providedIn: 'root' })
export class PhotoRepository {
  private readonly supabase = inject(SupabaseService);

  private get db() {
    return this.supabase.client;
  }

  async list(memberId: Uuid): Promise<ProgressPhoto[]> {
    const { data, error } = await this.db
      .from('progress_photos')
      .select('id, storage_path, taken_at, local_day, note')
      .eq('member_id', memberId)
      .order('taken_at', { ascending: false });
    if (error) throw error;
    const rows = data as PhotoRow[];
    if (!rows.length) return [];
    const { data: signed } = await this.db.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), URL_TTL_SECONDS);
    const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
    return rows.map((r) => ({
      id: r.id, storagePath: r.storage_path, takenAt: r.taken_at, localDay: r.local_day, note: r.note,
      url: urls.get(r.storage_path) ?? null,
    }));
  }

  async add(memberId: Uuid, userId: Uuid, image: Blob, note: string | null): Promise<void> {
    const path = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error: upErr } = await this.db.storage.from(BUCKET).upload(path, image, { contentType: 'image/jpeg', upsert: false });
    if (upErr) throw upErr;
    const { error } = await this.db.from('progress_photos').insert({ member_id: memberId, storage_path: path, note: note?.trim() || null });
    if (error) {
      // Si la fila no se pudo guardar, no dejamos el archivo huérfano.
      await this.db.storage.from(BUCKET).remove([path]);
      throw error;
    }
  }

  async remove(photo: ProgressPhoto): Promise<void> {
    const { error } = await this.db.from('progress_photos').delete().eq('id', photo.id);
    if (error) throw error;
    await this.db.storage.from(BUCKET).remove([photo.storagePath]);
  }
}
