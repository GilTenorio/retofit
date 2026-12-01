import { MyProgress, WeightRecordView } from '../../domain/entities';

/** Forma JSON que devuelve la función SQL get_my_progress. */
export interface MyProgressJson {
  memberId: string;
  shareWeight: boolean;
  shareWeightWithAdmin: boolean;
  goal: {
    startWeightKg: number | string;
    targetWeightKg: number | string;
    startDate: string;
    targetDate: string;
    weeklyTargetKg: number | string | null;
    lockedAt: string | null;
  } | null;
  records: {
    id: string;
    weightKg: number | string;
    recordedAt: string;
    localDay: string;
    note: string | null;
    editable: boolean;
    edited: boolean;
  }[];
}

export function mapMyProgress(challengeId: string, json: MyProgressJson): MyProgress {
  const records: WeightRecordView[] = (json.records ?? []).map((r) => ({
    id: r.id,
    memberId: json.memberId,
    weightKg: Number(r.weightKg),
    recordedAt: r.recordedAt,
    localDay: r.localDay,
    note: r.note,
    editable: r.editable,
    edited: r.edited,
  }));
  records.sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  return {
    challengeId,
    memberId: json.memberId,
    shareWeight: json.shareWeight,
    shareWeightWithAdmin: json.shareWeightWithAdmin,
    goal: json.goal
      ? {
          memberId: json.memberId,
          startWeightKg: Number(json.goal.startWeightKg),
          targetWeightKg: Number(json.goal.targetWeightKg),
          startDate: json.goal.startDate,
          targetDate: json.goal.targetDate,
          weeklyTargetKg: json.goal.weeklyTargetKg === null ? null : Number(json.goal.weeklyTargetKg),
          lockedAt: json.goal.lockedAt,
        }
      : null,
    records,
  };
}
