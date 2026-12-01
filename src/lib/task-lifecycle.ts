export const TASK_STATUS_VALUES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
  "CANCELLED",
] as const;

export const OPEN_TASK_STATUSES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
] as const;

export const CANCEL_REASON_MIN_LENGTH = 3;
export const CANCEL_REASON_MAX_LENGTH = 1000;

export type TaskStatusValue = (typeof TASK_STATUS_VALUES)[number];

export type ResolveTaskLifecycleParams = {
  mode: "CREATE" | "UPDATE";
  currentStatus: string | null;
  currentStartedAt: Date | null;
  currentCancelledAt: Date | null;
  currentCancelReason: string | null;
  currentCompletedAt: Date | null;
  nextStatus?: string;
  nextStartedAt?: Date | null;
  nextCancelReason?: string | null;
  now?: Date;
};

export type ResolveTaskLifecycleResult =
  | {
      ok: true;
      status: string;
      targetStatus: string;
      statusChanged: boolean;
      startedAt: Date | null;
      autoFilledStartedAt: boolean;
      cancelledAt: Date | null;
      cancelReason: string | null;
      completedAt: Date | null;
      restoredFromCancelled: boolean;
      cancelReasonUpdated: boolean;
    }
  | {
      ok: false;
      status: 400;
      error: string;
    };

export function parseOptionalDateInput(
  val: string | Date | null | undefined,
  fieldLabel = "Định dạng ngày giờ"
): { ok: true; value: Date | null | undefined } | { ok: false; error: string } {
  if (val === undefined) return { ok: true, value: undefined };
  if (val === null) return { ok: true, value: null };
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) {
      return { ok: false, error: `${fieldLabel} không hợp lệ` };
    }
    return { ok: true, value: val };
  }
  const trimmed = val.trim();
  if (trimmed === "") return { ok: true, value: null };
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: `${fieldLabel} không hợp lệ` };
  }
  return { ok: true, value: parsed };
}

function validateCancelReason(raw: string | null | undefined):
  | { ok: true; value: string }
  | { ok: false; error: string } {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed.length < CANCEL_REASON_MIN_LENGTH) {
    return {
      ok: false,
      error: `Vui lòng nhập lý do hủy tối thiểu ${CANCEL_REASON_MIN_LENGTH} ký tự (không tính khoảng trắng).`,
    };
  }
  if (trimmed.length > CANCEL_REASON_MAX_LENGTH) {
    return {
      ok: false,
      error: `Lý do hủy không được vượt quá ${CANCEL_REASON_MAX_LENGTH} ký tự.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function resolveTaskLifecycleTransition(
  params: ResolveTaskLifecycleParams
): ResolveTaskLifecycleResult {
  const now = params.now ?? new Date();
  const targetStatus = params.nextStatus ?? params.currentStatus ?? "TODO";
  const statusChanged =
    params.mode === "CREATE"
      ? true
      : params.nextStatus !== undefined && params.nextStatus !== params.currentStatus;

  let cancelReason: string | null = params.currentCancelReason;
  let cancelledAt: Date | null = params.currentCancelledAt;
  let completedAt: Date | null = params.currentCompletedAt;
  let restoredFromCancelled = false;
  let cancelReasonUpdated = false;

  if (targetStatus === "CANCELLED") {
    if (params.mode === "CREATE" || statusChanged) {
      const checked = validateCancelReason(params.nextCancelReason);
      if (!checked.ok) {
        return { ok: false, status: 400, error: checked.error };
      }
      cancelReason = checked.value;
      cancelledAt = now;
      completedAt = null;
    } else {
      // UPDATE keeping status = CANCELLED (EC-02)
      if (params.nextCancelReason !== undefined) {
        const checked = validateCancelReason(params.nextCancelReason);
        if (!checked.ok) {
          return { ok: false, status: 400, error: checked.error };
        }
        cancelReasonUpdated = checked.value !== (params.currentCancelReason ?? "").trim();
        cancelReason = checked.value;
      }
      cancelledAt = params.currentCancelledAt ?? now;
      completedAt = null;
    }
  } else {
    if (params.mode === "CREATE" || params.currentStatus === "CANCELLED") {
      restoredFromCancelled = params.mode === "UPDATE" && params.currentStatus === "CANCELLED";
      cancelReason = null;
      cancelledAt = null;
    }

    if (targetStatus === "DONE") {
      completedAt =
        params.mode === "CREATE" || params.currentStatus !== "DONE"
          ? now
          : params.currentCompletedAt ?? now;
    } else if (params.mode === "CREATE" || params.currentStatus === "DONE") {
      completedAt = null;
    }
  }

  const transitionedToInProgress =
    (params.mode === "CREATE" && targetStatus === "IN_PROGRESS") ||
    (params.mode === "UPDATE" &&
      params.currentStatus !== "IN_PROGRESS" &&
      targetStatus === "IN_PROGRESS");

  let startedAt: Date | null = params.currentStartedAt;
  let autoFilledStartedAt = false;

  if (params.nextStartedAt instanceof Date) {
    startedAt = params.nextStartedAt;
  } else if (params.nextStartedAt === undefined) {
    if (transitionedToInProgress && params.currentStartedAt === null) {
      startedAt = now;
      autoFilledStartedAt = true;
    } else {
      startedAt = params.currentStartedAt;
    }
  } else {
    // params.nextStartedAt === null
    if (transitionedToInProgress && params.currentStartedAt === null) {
      startedAt = now;
      autoFilledStartedAt = true;
    } else {
      // EC-04: User explicitly cleared startedAt while already IN_PROGRESS (or any non-transition)
      startedAt = null;
    }
  }

  return {
    ok: true,
    status: targetStatus,
    targetStatus,
    statusChanged,
    startedAt,
    autoFilledStartedAt,
    cancelledAt,
    cancelReason,
    completedAt,
    restoredFromCancelled,
    cancelReasonUpdated,
  };
}
