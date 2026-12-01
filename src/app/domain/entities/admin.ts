import { ChallengeStatus } from './challenge';
import { IsoDateTime, LocalDay, Uuid } from './common';

/** Resumen del panel de superadministrador: solo conteos, nunca datos de salud. */
export interface AdminStats {
  users: number;
  newUsers7d: number;
  newUsers30d: number;
  activeUsers7d: number;
  suspendedUsers: number;
  superadmins: number;
  challenges: Record<ChallengeStatus, number>;
  activeMembers: number;
  logs7d: number;
}

export interface AdminUser {
  id: Uuid;
  displayName: string;
  email: string;
  createdAt: IsoDateTime;
  lastSignInAt: IsoDateTime | null;
  challenges: number;
  isSuperadmin: boolean;
  suspendedAt: IsoDateTime | null;
  suspendedReason: string | null;
}

export interface AdminChallenge {
  id: Uuid;
  name: string;
  status: ChallengeStatus;
  startDate: LocalDay;
  endDate: LocalDay;
  timezone: string;
  members: number;
  ownerName: string | null;
  createdAt: IsoDateTime;
}

export interface AdminAction {
  id: Uuid;
  createdAt: IsoDateTime;
  actorName: string | null;
  subjectName: string | null;
  challengeName: string | null;
  action: string;
  reason: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
}

/** Configuración general de la app (una sola fila). */
export interface AppSettings {
  announcementEs: string;
  announcementEn: string;
  announcementLevel: 'info' | 'warning';
  allowChallengeCreation: boolean;
}
