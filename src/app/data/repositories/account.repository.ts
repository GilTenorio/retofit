import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../../core/supabase/supabase.service';

export interface DeleteAccountResult {
  handedOver: number;
  cancelled: number;
}

/** Exportar mis datos (función SQL) y eliminar mi cuenta (Edge Function delete-account). */
@Injectable({ providedIn: 'root' })
export class AccountRepository {
  private readonly supabase = inject(SupabaseService);

  /** Todo lo mío en un objeto JSON listo para descargar. */
  async exportMyData(): Promise<Record<string, unknown>> {
    const { data, error } = await this.supabase.client.rpc('export_my_data');
    if (error) throw error;
    return data as Record<string, unknown>;
  }

  /** Borra la cuenta para siempre. El servidor pasa la administración de mis retos a otra persona. */
  async deleteMyAccount(): Promise<DeleteAccountResult> {
    const { data, error } = await this.supabase.client.functions.invoke<DeleteAccountResult & { ok: boolean }>('delete-account', {
      body: { confirm: 'DELETE' },
    });
    if (error) throw error;
    return { handedOver: data?.handedOver ?? 0, cancelled: data?.cancelled ?? 0 };
  }
}
