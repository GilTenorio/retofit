import {
  Challenge, ChallengeInput, ChallengeMemberView, ChallengeMode, ChallengePreview, ChallengeStatus, ChallengeSummary,
  DEFAULT_POINTS_CONFIG, LogFrequency, MemberRole, MemberStatus, PointsConfig, RankingCriterion,
} from '../../domain/entities';

export interface ChallengeRow {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  cover_url: string | null;
  start_date: string;
  end_date: string;
  timezone: string;
  max_participants: number;
  requires_approval: boolean;
  log_frequency: string;
  weigh_in_weekday: number | null;
  ranking_criterion: string;
  modes: string[];
  rules: string;
  points_config: Partial<PointsConfig> | null;
  allow_weight_sharing: boolean;
  status: string;
  created_at: string;
}

export interface ChallengeSummaryRow {
  id: string;
  name: string;
  description: string;
  cover_url: string | null;
  start_date: string;
  end_date: string;
  timezone: string;
  status: string;
  ranking_criterion: string;
  max_participants: number;
  member_count: number;
  my_member_id: string;
  my_role: string;
  my_status: string;
  pending_requests: number;
}

export interface MemberViewRow {
  member_id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  status: string;
  joined_at: string;
  total_points: number | null;
  is_me: boolean;
}

export interface PreviewRow {
  challenge_id: string;
  name: string;
  description: string;
  cover_url: string | null;
  start_date: string;
  end_date: string;
  status: string;
  member_count: number;
  max_participants: number;
  requires_approval: boolean;
  owner_name: string | null;
  already_member: boolean;
}

const STATUSES: ChallengeStatus[] = ['pending', 'active', 'finished', 'cancelled'];
const MODES: ChallengeMode[] = ['individual_goal', 'consistency', 'habits', 'group_goal', 'points', 'goal_percentage'];
const MEMBER_STATUSES: MemberStatus[] = ['pending', 'active', 'left', 'removed'];

const status = (s: string): ChallengeStatus => (STATUSES.includes(s as ChallengeStatus) ? (s as ChallengeStatus) : 'pending');
const criterion = (s: string): RankingCriterion => (s === 'points' ? 'points' : 'progress');
const frequency = (s: string): LogFrequency => (s === 'weekly' ? 'weekly' : 'daily');
const role = (s: string): MemberRole => (s === 'admin' ? 'admin' : 'participant');
const memberStatus = (s: string): MemberStatus =>
  MEMBER_STATUSES.includes(s as MemberStatus) ? (s as MemberStatus) : 'pending';

export function mapPointsConfig(raw: Partial<PointsConfig> | null | undefined): PointsConfig {
  const out = { ...DEFAULT_POINTS_CONFIG };
  for (const key of Object.keys(out) as (keyof PointsConfig)[]) {
    const v = Number(raw?.[key]);
    if (Number.isFinite(v)) out[key] = v;
  }
  return out;
}

export function mapChallenge(row: ChallengeRow): Challenge & { allowWeightSharing: boolean } {
  return {
    id: row.id,
    ownerId: row.owner_id ?? '',
    name: row.name,
    description: row.description ?? '',
    coverUrl: row.cover_url,
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone,
    maxParticipants: row.max_participants,
    inviteCode: null,
    requiresApproval: row.requires_approval,
    logFrequency: frequency(row.log_frequency),
    weighInWeekday: row.weigh_in_weekday,
    rankingCriterion: criterion(row.ranking_criterion),
    modes: (row.modes ?? []).filter((m): m is ChallengeMode => MODES.includes(m as ChallengeMode)),
    rules: row.rules ?? '',
    pointsConfig: mapPointsConfig(row.points_config),
    allowWeightSharing: row.allow_weight_sharing,
    status: status(row.status),
    createdAt: row.created_at,
  };
}

export function mapChallengeSummary(row: ChallengeSummaryRow): ChallengeSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    coverUrl: row.cover_url,
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone,
    status: status(row.status),
    rankingCriterion: criterion(row.ranking_criterion),
    maxParticipants: row.max_participants,
    memberCount: Number(row.member_count) || 0,
    myMemberId: row.my_member_id,
    myRole: role(row.my_role),
    myStatus: memberStatus(row.my_status),
    pendingRequests: Number(row.pending_requests) || 0,
  };
}

export function mapMemberView(row: MemberViewRow): ChallengeMemberView {
  return {
    memberId: row.member_id,
    userId: row.user_id,
    displayName: row.display_name ?? '',
    avatarUrl: row.avatar_url,
    role: role(row.role),
    status: memberStatus(row.status),
    joinedAt: row.joined_at,
    totalPoints: Number(row.total_points) || 0,
    isMe: row.is_me,
  };
}

export function mapPreview(row: PreviewRow): ChallengePreview {
  return {
    challengeId: row.challenge_id,
    name: row.name,
    description: row.description ?? '',
    coverUrl: row.cover_url,
    startDate: row.start_date,
    endDate: row.end_date,
    status: status(row.status),
    memberCount: Number(row.member_count) || 0,
    maxParticipants: row.max_participants,
    requiresApproval: row.requires_approval,
    ownerName: row.owner_name,
    alreadyMember: row.already_member,
  };
}

/** Parámetros de la función SQL create_challenge. */
export function toCreateChallengeParams(input: ChallengeInput): Record<string, unknown> {
  return {
    p_name: input.name.trim(),
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_timezone: input.timezone,
    p_description: input.description.trim(),
    p_max_participants: input.maxParticipants,
    p_requires_approval: input.requiresApproval,
    p_log_frequency: input.logFrequency,
    p_weigh_in_weekday: input.logFrequency === 'weekly' ? input.weighInWeekday : null,
    p_ranking_criterion: input.rankingCriterion,
    p_modes: input.modes,
    p_rules: input.rules.trim(),
    p_points_config: input.pointsConfig,
    p_allow_weight_sharing: input.allowWeightSharing,
  };
}

/** Columnas que el administrador puede actualizar directamente (el trigger valida qué se puede cambiar según el estado). */
export function toChallengeUpdateRow(input: ChallengeInput): Partial<ChallengeRow> {
  return {
    name: input.name.trim(),
    description: input.description.trim(),
    start_date: input.startDate,
    end_date: input.endDate,
    timezone: input.timezone,
    max_participants: input.maxParticipants,
    requires_approval: input.requiresApproval,
    log_frequency: input.logFrequency,
    weigh_in_weekday: input.logFrequency === 'weekly' ? input.weighInWeekday : null,
    ranking_criterion: input.rankingCriterion,
    modes: input.modes,
    rules: input.rules.trim(),
    points_config: input.pointsConfig,
    allow_weight_sharing: input.allowWeightSharing,
  };
}

export function challengeToInput(c: Challenge & { allowWeightSharing: boolean }): ChallengeInput {
  return {
    name: c.name,
    description: c.description,
    startDate: c.startDate,
    endDate: c.endDate,
    timezone: c.timezone,
    maxParticipants: c.maxParticipants,
    requiresApproval: c.requiresApproval,
    logFrequency: c.logFrequency,
    weighInWeekday: c.weighInWeekday,
    rankingCriterion: c.rankingCriterion,
    modes: [...c.modes],
    rules: c.rules,
    pointsConfig: { ...c.pointsConfig },
    allowWeightSharing: c.allowWeightSharing,
  };
}
