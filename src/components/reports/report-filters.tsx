"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Filter, Lock, RotateCcw, X } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { FOCUS_RING, dayStr, type FilterDraft, type ReportData } from "./types";

export type Option = { value: string; label: string; hint?: string };

/**
 * Ô chọn nhiều giá trị dạng dropdown có tìm kiếm. `locked` = hiển thị khóa (icon Lock + tooltip).
 * Bàn phím: mở -> focus vào ô tìm (hoặc mục đầu), mũi tên lên/xuống di chuyển giữa các mục, Esc đóng và trả focus về nút.
 */
export function MultiSelect({
  label,
  options,
  value,
  onChange,
  placeholder,
  locked,
  lockedHint,
  minSelected = 0,
}: {
  label: string;
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  locked?: boolean;
  lockedHint?: string;
  minSelected?: number;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const listId = `${uid}-list`;
  const hintId = `${uid}-hint`;
  const labelId = `${uid}-label`;
  const triggerId = `${uid}-trigger`;

  // Đóng dropdown khi bấm ra ngoài / nhấn Esc (Esc trả focus về nút mở)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Vừa mở -> đưa focus vào ô tìm (nếu có) hoặc mục đầu tiên
  useEffect(() => {
    if (!open) return;
    const first = searchRef.current ?? panelRef.current?.querySelector<HTMLElement>('[role="option"]');
    first?.focus();
  }, [open]);

  const selected = options.filter((o) => value.includes(o.value));
  const summary =
    selected.length === 0
      ? placeholder
      : selected.length <= 2
        ? selected.map((o) => o.label).join(", ")
        : `${selected.length} đã chọn`;
  const shown = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options;

  const toggle = (v: string) => {
    if (value.includes(v)) {
      if (value.length <= minSelected) return;
      onChange(value.filter((x) => x !== v));
    } else {
      onChange([...value, v]);
    }
  };

  // Mũi tên lên/xuống: di chuyển focus giữa ô tìm và các mục
  const onPanelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('input, [role="option"], button[data-ms-action]') ?? []);
    if (items.length === 0) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
    items[next].focus();
  };

  const allSelected = shown.length > 0 && shown.every((o) => value.includes(o.value));

  const trigger = (
    // Khóa: dùng aria-disabled (vẫn focus được để đọc lý do) thay vì disabled
    <button
      ref={triggerRef}
      id={triggerId}
      type="button"
      aria-labelledby={`${labelId} ${triggerId}`}
      aria-disabled={locked || undefined}
      aria-describedby={locked && lockedHint ? hintId : undefined}
      aria-haspopup={locked ? undefined : "listbox"}
      aria-expanded={locked ? undefined : open}
      aria-controls={open && !locked ? listId : undefined}
      onClick={() => {
        if (!locked) setOpen((o) => !o);
      }}
      onKeyDown={(e) => {
        if (!locked && !open && e.key === "ArrowDown") {
          e.preventDefault();
          setOpen(true);
        }
      }}
      className={`flex h-8.5 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-xs transition-colors ${FOCUS_RING} ${
        locked
          ? "cursor-not-allowed border-line bg-surface-2 text-muted"
          : "cursor-pointer border-line bg-surface hover:border-accent/60 text-foreground"
      }`}
    >
      <span className="truncate">{summary}</span>
      {locked ? (
        <>
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="sr-only">(đã khóa)</span>
        </>
      ) : (
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
      )}
    </button>
  );

  return (
    <div ref={ref} className="relative min-w-0">
      <div id={labelId} className="mb-1 text-[11px] font-semibold text-muted">{label}</div>
      {locked && lockedHint ? (
        <>
          <Tooltip content={lockedHint}>
            <div>{trigger}</div>
          </Tooltip>
          <span id={hintId} className="sr-only">
            {lockedHint}
          </span>
          {/* Hiện lý do khóa ngay dưới nhãn (cả mobile / tablet không có hover) */}
          <p className="mt-1 flex items-start gap-1 text-[11px] text-muted">
            <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            {lockedHint}
          </p>
        </>
      ) : (
        trigger
      )}
      {open && !locked && (
        <div ref={panelRef} onKeyDown={onPanelKeyDown} className="absolute left-0 right-0 z-30 mt-1 min-w-52 rounded-lg border border-line bg-surface shadow-xl">
          {options.length > 6 && (
            <div className="border-b border-line p-2">
              <input
                ref={searchRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm..."
                aria-label={`Tìm trong ${label}`}
                className={`h-7 w-full rounded-md border border-line bg-surface-2 px-2 text-xs outline-none focus:border-accent ${FOCUS_RING}`}
              />
            </div>
          )}
          {/* Chọn / bỏ chọn nhanh (áp dụng cho các mục đang hiển thị) */}
          <div className="flex items-center justify-between border-b border-line px-3 py-1">
            <button
              type="button"
              data-ms-action
              disabled={allSelected}
              onClick={() => onChange(Array.from(new Set([...value, ...shown.map((o) => o.value)])))}
              className="cursor-pointer rounded text-[11px] font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default disabled:opacity-40 disabled:no-underline"
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              data-ms-action
              disabled={value.length <= minSelected}
              onClick={() => onChange(value.slice(0, minSelected))}
              className="cursor-pointer rounded text-[11px] font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default disabled:opacity-40 disabled:no-underline"
            >
              Bỏ chọn
            </button>
          </div>
          <div id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="max-h-56 overflow-y-auto py-1">
            {shown.map((o) => {
              const on = value.includes(o.value);
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  key={o.value}
                  onClick={() => toggle(o.value)}
                  className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                      on ? "border-accent bg-accent text-white" : "border-line"
                    }`}
                  >
                    {on && <Check className="h-3 w-3" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.hint && <span className="shrink-0 text-[10px] text-muted">{o.hint}</span>}
                </button>
              );
            })}
            {shown.length === 0 && <div className="px-3 py-2 text-xs text-muted">Không có kết quả</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function ReportFilters({
  data,
  draft,
  onChange,
  onReset,
  fetching,
}: {
  data: ReportData;
  draft: FilterDraft;
  onChange: (next: FilterDraft) => void;
  onReset: () => void;
  fetching: boolean;
}) {
  // Mobile: bộ lọc thu gọn mặc định
  const [expanded, setExpanded] = useState(false);
  const { scope, lockedTeamId, options, filters } = data;

  const teamLocked = scope === "one_team" || scope === "self";
  const userLocked = scope === "self";
  const teamValue = useMemo(
    () => (scope === "one_team" && lockedTeamId ? [lockedTeamId] : scope === "one_team" || scope === "self" ? [] : draft.teamIds),
    [scope, lockedTeamId, draft.teamIds]
  );

  // Scope self: chỉ có chính mình (accountReports chỉ gồm người được phép xem)
  const selfUser = scope === "self" ? data.accountReports[0] ?? null : null;

  // Thành viên chọn được: nếu đã chọn nhóm thì gồm thành viên thuộc các nhóm đó và leader của các nhóm đó
  const userOptions = useMemo(() => {
    if (selfUser) return [{ value: selfUser.userId, label: selfUser.name, hint: selfUser.title ?? undefined }];
    const leaderIds = new Set(options.teams.filter((t) => teamValue.includes(t.id) && t.leaderId).map((t) => t.leaderId as string));
    const list = teamValue.length
      ? options.users.filter((u) => (u.teamId && teamValue.includes(u.teamId)) || leaderIds.has(u.id))
      : options.users;
    return list.map((u) => ({ value: u.id, label: u.name, hint: u.title ?? undefined }));
  }, [options.users, options.teams, teamValue, selfUser]);
  const userValue = selfUser ? [selfUser.userId] : userLocked ? options.users.map((u) => u.id) : draft.userIds;

  const fromVal = draft.from || filters.from.slice(0, 10);
  const toVal = draft.to || filters.to.slice(0, 10);

  const setPeriod = (from: string, to: string) => onChange({ ...draft, from, to });

  const [today] = useState(() => new Date());
  const presets = useMemo(() => {
    const todayStr = dayStr(today);
    const dow = (today.getUTCDay() + 6) % 7; // Thứ 2 = 0
    const monday = new Date(today.getTime() - dow * 86400000);
    const monthStart = `${todayStr.slice(0, 8)}01`;
    const d30 = dayStr(new Date(today.getTime() - 29 * 86400000));
    const sprint = data.burndownSprint && data.burndown.length ? { from: data.burndown[0].date, to: data.burndown[data.burndown.length - 1].date } : null;
    return [
      { key: "week", label: "Tuần này", from: dayStr(monday), to: todayStr },
      { key: "month", label: "Tháng này", from: monthStart, to: todayStr },
      { key: "30d", label: "30 ngày", from: d30, to: todayStr },
      { key: "sprint", label: "Sprint hiện tại", from: sprint?.from ?? "", to: sprint?.to ?? "", disabled: !sprint },
    ];
  }, [today, data.burndown, data.burndownSprint]);

  const projectOptions = options.projects.map((p) => ({ value: p.id, label: p.name, hint: p.key }));
  const teamOptions = options.teams.map((t) => ({ value: t.id, label: t.name, hint: `${t.memberCount} người` }));
  // Nhóm bị khóa nhưng không có trong options -> vẫn hiển thị nhãn dự phòng
  if (lockedTeamId && !options.teams.some((t) => t.id === lockedTeamId)) {
    teamOptions.push({ value: lockedTeamId, label: "Nhóm của bạn", hint: "" });
  }

  const changeTeams = (ids: string[]) => {
    // Bỏ các thành viên không còn thuộc nhóm đã chọn (leader của nhóm vẫn được giữ)
    const leaderIds = new Set(options.teams.filter((t) => ids.includes(t.id) && t.leaderId).map((t) => t.leaderId as string));
    const allowed = ids.length
      ? new Set(options.users.filter((u) => (u.teamId && ids.includes(u.teamId)) || leaderIds.has(u.id)).map((u) => u.id))
      : null;
    onChange({ ...draft, teamIds: ids, userIds: allowed ? draft.userIds.filter((id) => allowed.has(id)) : draft.userIds });
  };

  // Chip lọc đang áp dụng
  const chips: { key: string; label: string; onRemove?: () => void }[] = [];
  if (draft.projectIds.length > 0 && options.projects.length > 1) {
    for (const id of draft.projectIds) {
      const p = options.projects.find((x) => x.id === id);
      if (p) {
        chips.push({
          key: `p-${id}`,
          label: `Dự án: ${p.name}`,
          onRemove: draft.projectIds.length > 1 ? () => onChange({ ...draft, projectIds: draft.projectIds.filter((x) => x !== id) }) : undefined,
        });
      }
    }
  }
  for (const id of teamValue) {
    const t = options.teams.find((x) => x.id === id);
    const name = t?.name ?? (id === lockedTeamId ? "Nhóm của bạn" : null);
    if (name) chips.push({ key: `t-${id}`, label: `Nhóm: ${name}`, onRemove: teamLocked ? undefined : () => changeTeams(teamValue.filter((x) => x !== id)) });
  }
  if (!userLocked) {
    for (const id of draft.userIds) {
      const u = options.users.find((x) => x.id === id);
      if (u) chips.push({ key: `u-${id}`, label: `Thành viên: ${u.name}`, onRemove: () => onChange({ ...draft, userIds: draft.userIds.filter((x) => x !== id) }) });
    }
  }
  chips.push({
    key: "period",
    label: `Kỳ: ${fromVal.split("-").reverse().join("/")} – ${toVal.split("-").reverse().join("/")}${filters.defaultPeriod && !draft.from && !draft.to ? " (mặc định)" : ""}`,
    onRemove: draft.from || draft.to ? () => setPeriod("", "") : undefined,
  });

  const dateInput =
    `h-8.5 w-full rounded-lg border border-line bg-surface px-2 text-xs text-foreground outline-none focus:border-accent ${FOCUS_RING}`;

  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="report-filter-panel"
          onClick={() => setExpanded((e) => !e)}
          className={`flex cursor-pointer items-center gap-1.5 rounded text-xs font-semibold text-foreground sm:cursor-default ${FOCUS_RING}`}
        >
          <Filter className="h-3.5 w-3.5 text-muted-light" />
          Bộ lọc
          {fetching && (
            <span role="status" className="text-[11px] font-normal text-muted">
              đang cập nhật...
            </span>
          )}
          <ChevronDown className={`h-3.5 w-3.5 text-muted transition-transform sm:hidden ${expanded ? "rotate-180" : ""}`} />
        </button>
        <button
          type="button"
          onClick={onReset}
          className={`flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-foreground hover:bg-accent-subtle ${FOCUS_RING}`}
        >
          <RotateCcw className="h-3.5 w-3.5 text-accent" aria-hidden />
          Đặt lại
        </button>
      </div>

      <div id="report-filter-panel" className={`${expanded ? "block" : "hidden"} sm:block`}>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MultiSelect
            label="Dự án"
            options={projectOptions}
            value={draft.projectIds}
            onChange={(v) => onChange({ ...draft, projectIds: v })}
            placeholder="Chọn dự án"
            minSelected={1}
          />
          <MultiSelect
            label="Nhóm"
            options={teamOptions}
            value={teamValue}
            onChange={changeTeams}
            placeholder={scope === "self" ? "Không áp dụng" : "Tất cả nhóm"}
            locked={teamLocked}
            lockedHint={
              scope === "one_team" ? "Nhóm bị khóa theo quyền của bạn (chỉ xem nhóm mình phụ trách)" : "Bạn chỉ có quyền xem số liệu của chính mình"
            }
          />
          <MultiSelect
            label="Thành viên"
            options={userOptions}
            value={userValue}
            onChange={(v) => onChange({ ...draft, userIds: v })}
            placeholder="Tất cả thành viên"
            locked={userLocked}
            lockedHint="Bạn chỉ có quyền xem số liệu của chính mình"
          />
          <div>
            <div className="mb-1 text-[11px] font-semibold text-muted">Kỳ báo cáo</div>
            <div className="flex items-center gap-1.5">
              <input type="date" aria-label="Từ ngày" value={fromVal} max={toVal} onChange={(e) => setPeriod(e.target.value, toVal)} className={dateInput} />
              <span className="text-muted">–</span>
              <input type="date" aria-label="Đến ngày" value={toVal} min={fromVal} onChange={(e) => setPeriod(fromVal, e.target.value)} className={dateInput} />
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-muted">Nhanh:</span>
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              disabled={p.disabled}
              aria-pressed={fromVal === p.from && toVal === p.to}
              onClick={() => setPeriod(p.from, p.to)}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING} ${
                fromVal === p.from && toVal === p.to
                  ? "border-accent bg-accent text-white"
                  : "border-line text-muted hover:border-accent/60 hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <span
            key={c.key}
            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-foreground"
          >
            {c.label}
            {c.onRemove ? (
              <button type="button" onClick={c.onRemove} aria-label={`Bỏ lọc ${c.label}`} className={`cursor-pointer rounded-full text-muted hover:text-accent ${FOCUS_RING}`}>
                <X className="h-3 w-3" />
              </button>
            ) : (
              c.key.startsWith("t-") && <Lock className="h-3 w-3 text-muted" />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
