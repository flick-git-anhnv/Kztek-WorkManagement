import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveTaskLifecycleTransition,
  parseOptionalDateInput,
  CANCEL_REASON_MAX_LENGTH,
} from "../../src/lib/task-lifecycle";

const T0 = new Date("2026-12-01T08:00:00.000Z");
const T1 = new Date("2026-12-01T09:30:00.000Z");
const T_CUSTOM = new Date("2026-11-28T08:30:00.000Z");

describe("parseOptionalDateInput", () => {
  it("handles undefined, null, empty string, valid ISO, and invalid string", () => {
    assert.deepEqual(parseOptionalDateInput(undefined), { ok: true, value: undefined });
    assert.deepEqual(parseOptionalDateInput(null), { ok: true, value: null });
    assert.deepEqual(parseOptionalDateInput("   "), { ok: true, value: null });

    const iso = parseOptionalDateInput("2026-12-01T01:30:00.000Z");
    assert.equal(iso.ok, true);
    if (iso.ok) assert.equal(iso.value?.toISOString(), "2026-12-01T01:30:00.000Z");

    const day = parseOptionalDateInput("2026-12-01");
    assert.equal(day.ok, true);

    const invalid = parseOptionalDateInput("invalid-date");
    assert.equal(invalid.ok, false);
  });
});

describe("resolveTaskLifecycleTransition — CANCELLED & cancelReason", () => {
  it("US-01 S1: requires cancelReason >= 3 chars when transitioning to CANCELLED", () => {
    const missing = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      now: T0,
    });
    assert.equal(missing.ok, false);

    const spaces = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "   ",
      now: T0,
    });
    assert.equal(spaces.ok, false);

    const tooShort = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "ab",
      now: T0,
    });
    assert.equal(tooShort.ok, false);

    const tooLong = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "x".repeat(CANCEL_REASON_MAX_LENGTH + 1),
      now: T0,
    });
    assert.equal(tooLong.ok, false);

    const valid = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "  Khách hàng thay đổi phạm vi  ",
      now: T0,
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.cancelReason, "Khách hàng thay đổi phạm vi");
      assert.equal(valid.cancelledAt?.toISOString(), T0.toISOString());
      assert.equal(valid.completedAt, null);
    }
  });

  it("EC-03: DONE -> CANCELLED clears completedAt, CANCELLED -> DONE sets completedAt and clears cancelReason", () => {
    const doneToCancel = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "DONE",
      currentStartedAt: T0,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: T0,
      nextStatus: "CANCELLED",
      nextCancelReason: "Trùng lặp công việc",
      now: T1,
    });
    assert.equal(doneToCancel.ok, true);
    if (doneToCancel.ok) {
      assert.equal(doneToCancel.completedAt, null);
      assert.equal(doneToCancel.cancelledAt?.toISOString(), T1.toISOString());
    }

    const cancelToDone = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "CANCELLED",
      currentStartedAt: T0,
      currentCancelledAt: T0,
      currentCancelReason: "Trùng lặp",
      currentCompletedAt: null,
      nextStatus: "DONE",
      now: T1,
    });
    assert.equal(cancelToDone.ok, true);
    if (cancelToDone.ok) {
      assert.equal(cancelToDone.cancelledAt, null);
      assert.equal(cancelToDone.cancelReason, null);
      assert.equal(cancelToDone.completedAt?.toISOString(), T1.toISOString());
      assert.equal(cancelToDone.restoredFromCancelled, true);
    }
  });

  it("EC-02: updating another field on CANCELLED task preserves cancelReason & cancelledAt unless empty reason passed", () => {
    const keepSame = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "CANCELLED",
      currentStartedAt: null,
      currentCancelledAt: T0,
      currentCancelReason: "Lý do cũ",
      currentCompletedAt: null,
      now: T1,
    });
    assert.equal(keepSame.ok, true);
    if (keepSame.ok) {
      assert.equal(keepSame.cancelReason, "Lý do cũ");
      assert.equal(keepSame.cancelledAt?.toISOString(), T0.toISOString());
    }

    const emptySent = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "CANCELLED",
      currentStartedAt: null,
      currentCancelledAt: T0,
      currentCancelReason: "Lý do cũ",
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "",
      now: T1,
    });
    assert.equal(emptySent.ok, false);
  });

  it("EC-11: CREATE with status CANCELLED requires valid cancelReason", () => {
    const fail = resolveTaskLifecycleTransition({
      mode: "CREATE",
      currentStatus: null,
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      now: T0,
    });
    assert.equal(fail.ok, false);

    const pass = resolveTaskLifecycleTransition({
      mode: "CREATE",
      currentStatus: null,
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "CANCELLED",
      nextCancelReason: "Hủy ngay khi tạo",
      now: T0,
    });
    assert.equal(pass.ok, true);
    if (pass.ok) {
      assert.equal(pass.cancelledAt?.toISOString(), T0.toISOString());
      assert.equal(pass.cancelReason, "Hủy ngay khi tạo");
    }
  });
});

describe("resolveTaskLifecycleTransition — startedAt", () => {
  it("US-04 S1: auto-fills startedAt when transitioning to IN_PROGRESS and currentStartedAt is null", () => {
    const res = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      now: T0,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.startedAt?.toISOString(), T0.toISOString());
      assert.equal(res.autoFilledStartedAt, true);
    }
  });

  it("US-04 S2 & EC-05: does NOT overwrite existing startedAt when transitioning to IN_PROGRESS", () => {
    const res = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: T_CUSTOM,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      now: T1,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.startedAt?.toISOString(), T_CUSTOM.toISOString());
      assert.equal(res.autoFilledStartedAt, false);
    }
  });

  it("US-04 S3: manual startedAt takes priority over auto-fill", () => {
    const res = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "TODO",
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      nextStartedAt: T_CUSTOM,
      now: T1,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.startedAt?.toISOString(), T_CUSTOM.toISOString());
      assert.equal(res.autoFilledStartedAt, false);
    }
  });

  it("EC-04: clearing startedAt to null while ALREADY in IN_PROGRESS keeps null (does not re-fill)", () => {
    const res = resolveTaskLifecycleTransition({
      mode: "UPDATE",
      currentStatus: "IN_PROGRESS",
      currentStartedAt: T0,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      nextStartedAt: null,
      now: T1,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.startedAt, null);
      assert.equal(res.autoFilledStartedAt, false);
    }
  });

  it("US-04 S6: CREATE in IN_PROGRESS auto-fills when empty, keeps custom when provided", () => {
    const auto = resolveTaskLifecycleTransition({
      mode: "CREATE",
      currentStatus: null,
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      now: T0,
    });
    assert.equal(auto.ok, true);
    if (auto.ok) {
      assert.equal(auto.startedAt?.toISOString(), T0.toISOString());
      assert.equal(auto.autoFilledStartedAt, true);
    }

    const custom = resolveTaskLifecycleTransition({
      mode: "CREATE",
      currentStatus: null,
      currentStartedAt: null,
      currentCancelledAt: null,
      currentCancelReason: null,
      currentCompletedAt: null,
      nextStatus: "IN_PROGRESS",
      nextStartedAt: T_CUSTOM,
      now: T0,
    });
    assert.equal(custom.ok, true);
    if (custom.ok) {
      assert.equal(custom.startedAt?.toISOString(), T_CUSTOM.toISOString());
      assert.equal(custom.autoFilledStartedAt, false);
    }
  });
});
