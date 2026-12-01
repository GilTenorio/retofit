import { Injectable, inject } from '@angular/core';
import {
  Challenge, ChallengeInput, ChallengeMemberView, ChallengePreview, ChallengeSummary, JoinResult, MemberRole, Uuid,
} from '../../domain/entities';
import { normalizeInviteCode } from '../../domain/rules';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { LocalDbService } from '../../core/storage/local-db.service';
import {
  ChallengeRow, ChallengeSummaryRow, MemberViewRow, PreviewRow, mapChallenge, mapChallengeSummary, mapMemberView,
  mapPreview, toChallengeUpdateRow, toCreateChallengeParams,
} from '../mappers/challenge.mapper';

export type ChallengeDetail = Challenge & { allowWeightSharing: boolean };

export interface EmailInvitation {
  id: Uuid;
  email: string;
  code: string;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  expiresAt: string | null;
  acceptedAt: string | null;
}

const CHALLENGE_COLUMNS =
  'id, owner_id, name, description, cover_url, start_date, end_date, timezone, max_participants, requires_approval, ' +
  'log_frequency, weigh_in_weekday, ranking_criterion, modes, rules, points_config, allow_weight_sharing, status, created_at';

const MY_CHALLENGES_CACHE = 'challenges:mine';
const COVER_BUCKET = 'challenge-covers';

/**
 * Acceso a retos. Las operaciones con reglas de negocio (crear, unirse, aprobar, salir…) son funciones
 * de PostgreSQL; aquí solo se llaman. La caché local permite ver "Mis retos" sin conexión (solo lectura).
 */
@Injectable({ providedIn: 'root' })
export class ChallengeRepository {
  private readonly supabase = inject(SupabaseService);
  private readonly localDb = inject(LocalDbService);

  private get db() {
    return this.supabase.client;
  }

  async listMine(): Promise<ChallengeSummary[]> {
    // Asegura que los estados (pendiente → activo → terminado) estén al día antes de leer.
    const sync = await this.db.rpc('sync_my_challenge_statuses');
    if (sync.error) throw sync.error;
    const { data, error } = await this.db.rpc('list_my_challenges');
    if (error) throw error;
    const list = ((data ?? []) as ChallengeSummaryRow[]).map(mapChallengeSummary);
    void this.localDb.setCached(MY_CHALLENGES_CACHE, list);
    return list;
  }

  cachedMine(): Promise<ChallengeSummary[] | null> {
    return this.localDb.getCached<ChallengeSummary[]>(MY_CHALLENGES_CACHE);
  }

  async get(id: Uuid): Promise<ChallengeDetail | null> {
    return this.localDb.fresh(`challenge:${id}`, async () => {
      const { data, error } = await this.db.from('challenges').select(CHALLENGE_COLUMNS).eq('id', id).maybeSingle<ChallengeRow>();
      if (error) throw error;
      return data ? mapChallenge(data) : null;
    });
  }

  async create(input: ChallengeInput): Promise<Uuid> {
    const { data, error } = await this.db.rpc('create_challenge', toCreateChallengeParams(input));
    if (error) throw error;
    return data as Uuid;
  }

  async update(id: Uuid, input: ChallengeInput): Promise<ChallengeDetail> {
    const { data, error } = await this.db
      .from('challenges')
      .update(toChallengeUpdateRow(input))
      .eq('id', id)
      .select(CHALLENGE_COLUMNS)
      .single<ChallengeRow>();
    if (error) throw error;
    return mapChallenge(data);
  }

  async preview(code: string): Promise<ChallengePreview | null> {
    const { data, error } = await this.db.rpc('preview_challenge_by_code', { p_code: normalizeInviteCode(code) });
    if (error) throw error;
    const rows = (data ?? []) as PreviewRow[];
    return rows.length ? mapPreview(rows[0]) : null;
  }

  async join(code: string): Promise<{ challengeId: Uuid; result: JoinResult }> {
    const { data, error } = await this.db.rpc('join_challenge', { p_code: normalizeInviteCode(code) });
    if (error) throw error;
    const row = ((data ?? []) as { challenge_id: string; result: string }[])[0];
    return { challengeId: row.challenge_id, result: row.result as JoinResult };
  }

  async getInviteCode(challengeId: Uuid): Promise<string | null> {
    const { data, error } = await this.db.rpc('get_invite_code', { p_challenge_id: challengeId });
    if (error) throw error;
    return (data as string | null) ?? null;
  }

  async regenerateInviteCode(challengeId: Uuid): Promise<string> {
    const { data, error } = await this.db.rpc('regenerate_invite_code', { p_challenge_id: challengeId });
    if (error) throw error;
    return data as string;
  }

  /** Invitación por correo: código de un solo uso, válido 14 días, que entra sin aprobación. */
  async createEmailInvitation(challengeId: Uuid, email: string): Promise<string> {
    const { data, error } = await this.db.rpc('create_email_invitation', { p_challenge_id: challengeId, p_email: email });
    if (error) throw error;
    return data as string;
  }

  async listEmailInvitations(challengeId: Uuid): Promise<EmailInvitation[]> {
    const { data, error } = await this.db
      .from('challenge_invitations')
      .select('id, email, code, is_active, expires_at, accepted_at')
      .eq('challenge_id', challengeId)
      .eq('kind', 'email')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data as { id: string; email: string; code: string; is_active: boolean; expires_at: string | null; accepted_at: string | null }[])
      .map((r) => ({
        id: r.id, email: r.email, code: r.code, expiresAt: r.expires_at, acceptedAt: r.accepted_at,
        status: r.accepted_at ? 'accepted' : !r.is_active ? 'revoked' : r.expires_at && Date.parse(r.expires_at) < Date.now() ? 'expired' : 'pending',
      }));
  }

  async revokeInvitation(id: Uuid): Promise<void> {
    const { error } = await this.db.rpc('revoke_invitation', { p_invitation_id: id });
    if (error) throw error;
  }

  async listMembers(challengeId: Uuid): Promise<ChallengeMemberView[]> {
    return this.localDb.fresh(`members:${challengeId}`, async () => {
      const { data, error } = await this.db.rpc('list_challenge_members', { p_challenge_id: challengeId });
      if (error) throw error;
      return ((data ?? []) as MemberViewRow[]).map(mapMemberView);
    });
  }

  async approveMember(memberId: Uuid): Promise<void> {
    const { error } = await this.db.rpc('approve_member', { p_member_id: memberId });
    if (error) throw error;
  }

  async removeMember(memberId: Uuid): Promise<void> {
    const { error } = await this.db.rpc('remove_member', { p_member_id: memberId });
    if (error) throw error;
  }

  async setMemberRole(memberId: Uuid, role: MemberRole): Promise<void> {
    const { error } = await this.db.rpc('set_member_role', { p_member_id: memberId, p_role: role });
    if (error) throw error;
  }

  async leave(challengeId: Uuid): Promise<void> {
    const { error } = await this.db.rpc('leave_challenge', { p_challenge_id: challengeId });
    if (error) throw error;
  }

  async cancel(challengeId: Uuid): Promise<void> {
    const { error } = await this.db.rpc('cancel_challenge', { p_challenge_id: challengeId });
    if (error) throw error;
  }

  /** Sube la portada (ya redimensionada) a challenge-covers/<id>/ y guarda la URL pública en el reto. */
  async uploadCover(challengeId: Uuid, file: Blob): Promise<string> {
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${challengeId}/cover-${Date.now()}.${ext}`;
    const storage = this.db.storage.from(COVER_BUCKET);
    const up = await storage.upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false, cacheControl: '31536000' });
    if (up.error) throw up.error;
    const url = storage.getPublicUrl(path).data.publicUrl;
    const { error } = await this.db.from('challenges').update({ cover_url: url }).eq('id', challengeId);
    if (error) throw error;
    // Limpia portadas anteriores (no crítico si falla).
    const old = await storage.list(challengeId);
    const stale = (old.data ?? []).map((o) => `${challengeId}/${o.name}`).filter((p) => p !== path);
    if (stale.length) void storage.remove(stale);
    return url;
  }
}
