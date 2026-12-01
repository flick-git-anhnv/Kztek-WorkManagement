"use client";

import { useEffect, useMemo, useState } from "react";
import { TaskListDialog } from "./task-list-dialog";
import { fmtDate, type DetailResponse, type MetricKey } from "./types";

export { Pill } from "./task-list-dialog";

export type DetailTarget = { metric: MetricKey; title: string; userId?: string; userName?: string };

/**
 * Modal danh sách task chi tiết của 1 chỉ số. Gọi API ?detail=<metric> với đúng bộ lọc đang áp dụng.
 * `queryBase` là query string bộ lọc (chưa gồm detail); nếu có target.userId thì ghi đè userIds.
 */
export function MetricDetailDialog({
  projectId,
  target,
  queryBase,
  onClose,
}: {
  projectId: string;
  target: DetailTarget | null;
  queryBase: (userId?: string) => string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<{ key: string; data: DetailResponse | null; error: string | null } | null>(null);
  const [tick, setTick] = useState(0);

  const reqKey = target ? `${target.metric}|${target.userId ?? ""}|${queryBase(target.userId)}|${tick}` : null;

  useEffect(() => {
    if (!target || !reqKey) return;
    const ctrl = new AbortController();
    const qs = `${queryBase(target.userId)}&detail=${target.metric}`;
    fetch(`/api/projects/${projectId}/reports?${qs}`, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Không tải được danh sách");
        setResult({ key: reqKey, data: body as DetailResponse, error: null });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setResult({ key: reqKey, data: null, error: err instanceof Error ? err.message : "Lỗi kết nối máy chủ" });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey, projectId]);

  const current = result && result.key === reqKey ? result : null;
  const tasks = useMemo(() => current?.data?.tasks ?? [], [current]);

  const subtitle = `${target?.userName ? `${target.userName} · ` : ""}${
    current?.data
      ? `${current.data.total} task · kỳ ${fmtDate(current.data.period.from)} – ${fmtDate(current.data.period.to)}`
      : current?.error
        ? "Không tải được dữ liệu"
        : "Đang tải..."
  }`;

  return (
    <TaskListDialog
      visible={!!target}
      title={target?.title ?? ""}
      subtitle={subtitle}
      loading={!!target && !current}
      error={current?.error ?? null}
      tasks={tasks}
      truncated={current?.data?.truncated}
      total={current?.data?.total}
      resetKey={reqKey ?? ""}
      onRetry={() => setTick((t) => t + 1)}
      onClose={() => {
        setResult(null);
        onClose();
      }}
    />
  );
}
