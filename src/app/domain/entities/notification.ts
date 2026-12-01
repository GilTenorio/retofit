import { IsoDateTime, Uuid } from './common';

/** Tipos de aviso que la app sabe mostrar. Los demás se muestran con un texto genérico. */
export const NOTIFICATION_TYPES = [
  'member_requested', 'member_joined', 'membership_approved', 'goal_unlocked', 'achievement_unlocked', 'challenge_started',
  'challenge_finished', 'reward_earned', 'reward_member_earned', 'reward_status', 'admin_handover', 'challenge_cancelled',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AppNotification {
  id: Uuid;
  type: NotificationType | 'other';
  /** Datos del aviso (nombre del reto, de la recompensa, etc.), tal como los guarda el servidor. */
  payload: Record<string, string | number | boolean | null>;
  readAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}
