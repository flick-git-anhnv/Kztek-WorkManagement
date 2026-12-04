"use client";

import type { ReactNode, RefObject } from "react";
import { Dropdown } from "primereact/dropdown";
import {
  ArrowUpDown,
  Eye,
  FileSpreadsheet,
  Filter,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { STATUSES, PRIORITIES, TASK_TYPES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// =============================================================================
// Toolbar Board công việc (tách từ board-view): hàng header, hàng lọc desktop,
// hàng tìm kiếm mobile + bottom sheet lọc. board-view chỉ truyền state xuống.
// =============================================================================

export type BoardView = "kanban" | "list";
export type ListGroupBy = "NONE" | "STATUS" | "SPRINT" | "ASSIGNEE" | "PROJECT";
export type SortBy = "MANUAL" | "PRIORITY" | "DUE_DATE" | "CREATED_AT" | "STORY_POINTS" | "TITLE" | (string & {});
export type SortOrder = "asc" | "desc";
export type FilterOption = { label: string; value: string };

export type BoardFilters = {
  search: string;
  sprint: string;
  assignee: string;
  status: string;
  priority: string;
  time: string;
  type: string;
};

export const DEFAULT_BOARD_FILTERS: BoardFilters = {
  search: "",
  sprint: "ALL",
  assignee: "ALL",
  status: "ALL",
  priority: "ALL",
  time: "ALL",
  type: "ALL",
};

const STATUS_OPTIONS: FilterOption[] = [
  { label: "Trạng thái", value: "ALL" },
  ...STATUSES.map((s) => ({ label: s.label, value: s.id })),
];
const PRIORITY_OPTIONS: FilterOption[] = [
  { label: "Ưu tiên", value: "ALL" },
  ...PRIORITIES.map((p) => ({ label: p.label, value: p.id })),
];
const TIME_OPTIONS: FilterOption[] = [
  { label: "Thời hạn", value: "ALL" },
  { label: "Hôm nay", value: "TODAY" },
  { label: "Tuần này", value: "THIS_WEEK" },
  { label: "Quá hạn", value: "OVERDUE" },
  { label: "Không hạn", value: "NO_DUE_DATE" },
];
const TYPE_OPTIONS: FilterOption[] = [
  { label: "Loại task", value: "ALL" },
  ...TASK_TYPES.map((t) => ({ label: t.label, value: t.id })),
];
const SORT_OPTIONS: FilterOption[] = [
  { label: "Kéo thả", value: "MANUAL" },
  { label: "Ưu tiên", value: "PRIORITY" },
  { label: "Hạn chót", value: "DUE_DATE" },
  { label: "Mới nhất", value: "CREATED_AT" },
  { label: "Points", value: "STORY_POINTS" },
  { label: "Tên A-Z", value: "TITLE" },
];
// Sắp xếp theo cột chỉ có ở chế độ Danh sách
const LIST_SORT_OPTIONS: FilterOption[] = [
  ...SORT_OPTIONS.map((o) => (o.value === "MANUAL" ? { ...o, label: "Mặc định" } : o)),
  { label: "Trạng thái", value: "STATUS" },
  { label: "Loại task", value: "TYPE" },
  { label: "Người thực hiện", value: "ASSIGNEE" },
  { label: "Sprint", value: "SPRINT" },
  { label: "Dự án", value: "PROJECT" },
  { label: "Cập nhật", value: "UPDATED_AT" },
];

// -----------------------------------------------------------------------------
// Nút chuyển chế độ Kanban / Danh sách
// -----------------------------------------------------------------------------
export function ViewSwitch({
  value,
  onChange,
  compact = false,
}: {
  value: BoardView;
  onChange: (v: BoardView) => void;
  compact?: boolean;
}) {
  const items: { id: BoardView; label: string; icon: typeof LayoutGrid }[] = [
    { id: "kanban", label: "Bảng cột", icon: LayoutGrid },
    { id: "list", label: "Danh sách", icon: List },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Chế độ xem"
      title="Chuyển chế độ xem (V)"
      className="inline-flex h-8.5 sm:h-9 shrink-0 rounded-xl border border-line bg-surface p-0.5"
    >
      {items.map(({ id, label, icon: Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            onClick={() => onChange(id)}
            className={cn(
              "h-full px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              active
                ? "bg-surface-3 text-foreground ring-1 ring-kz-orange/50 [[data-theme=light]_&]:bg-kz-navy [[data-theme=light]_&]:text-white [[data-theme=light]_&]:ring-0 shadow-sm"
                : "text-muted hover:text-foreground hover:bg-surface-2"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {/* Màn hình chưa đủ rộng thì chỉ hiện icon để không đẩy phần Sắp xếp ra ngoài toolbar */}
            {!compact && <span className="hidden 2xl:inline">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Hàng header: bộ chọn dự án + trạng thái | Thành viên, Notion | Import, Task mới
// -----------------------------------------------------------------------------
export function BoardHeaderBar({
  projectPicker,
  statusBadges,
  projectActions,
  canImport,
  onImport,
  canCreate,
  onNewTask,
}: {
  projectPicker: ReactNode;
  statusBadges?: ReactNode;
  projectActions?: ReactNode;
  canImport: boolean;
  onImport: () => void;
  canCreate: boolean;
  onNewTask: () => void;
}) {
  return (
    <div className="flex h-10 sm:h-12 shrink-0 items-center justify-between border-b border-line px-2.5 sm:px-4 gap-2 sm:gap-2.5 bg-surface/40 backdrop-blur-md">
      {/* Project Picker & Live Status */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        {projectPicker}
        {statusBadges}
      </div>

      {/* Primary Action Buttons */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {projectActions}

        {canImport && (
          <>
            {projectActions && <span className="hidden sm:block h-5 w-px bg-line mx-0.5" aria-hidden="true" />}
            <Button
              size="sm"
              variant="outline"
              onClick={onImport}
              title="Import Sprint & Task từ Excel/CSV (I)"
              aria-label="Import Sprint & Task"
              className="h-8.5 w-8.5 sm:w-auto sm:h-9 px-0 sm:px-3 text-xs font-bold rounded-xl border-kz-orange/60 text-accent bg-transparent hover:bg-accent-subtle hover:border-accent flex items-center justify-center gap-1.5"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Import</span>
            </Button>
          </>
        )}

        {/* New Task Button */}
        {canCreate ? (
          <Button
            size="sm"
            onClick={onNewTask}
            className="h-8.5 sm:h-9 px-3 sm:px-3.5 text-xs font-bold bg-accent hover:bg-accent/90 text-white shadow-md shadow-accent/25 rounded-xl"
          >
            <Plus className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Task mới</span>
            <span className="sm:hidden">Tạo</span>
          </Button>
        ) : (
          <span className="rounded-lg bg-surface-2 px-2 py-1 text-xs text-muted font-medium flex items-center gap-1 border border-line">
            <Eye className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Chỉ xem</span>
          </span>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Hàng lọc desktop (>= sm) + hàng tìm kiếm mobile (< sm)
// -----------------------------------------------------------------------------
export function BoardFilterBar({
  view,
  onViewChange,
  filters,
  onFiltersChange,
  sprintOptions,
  assigneeOptions,
  isMulti,
  sortBy,
  sortOrder,
  onSortChange,
  activeFilterCount,
  onResetFilters,
  searchInputRef,
  listControls,
  onOpenMobileFilter,
}: {
  view: BoardView;
  onViewChange: (v: BoardView) => void;
  filters: BoardFilters;
  onFiltersChange: (patch: Partial<BoardFilters>) => void;
  sprintOptions: FilterOption[];
  assigneeOptions: FilterOption[];
  isMulti: boolean;
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSortChange: (by: SortBy, order: SortOrder) => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  listControls?: ReactNode;
  onOpenMobileFilter: () => void;
}) {
  return (
    <>
      {/* Filter & Sorting Control Toolbar — Desktop (>= sm) */}
      <div
        className={cn(
          "hidden sm:flex items-center justify-between border-b border-line bg-surface/50 px-3.5 sm:px-4 py-1.5 text-xs gap-2.5 overflow-x-auto no-scrollbar shrink-0",
          view === "list" && "lg:flex-wrap" // thêm Nhóm theo + Cột nên cho xuống hàng
        )}
      >
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <ViewSwitch value={view} onChange={onViewChange} />
          <span className="h-5 w-px bg-line mx-0.5 shrink-0" aria-hidden="true" />

          {/* Search Box */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted pointer-events-none z-10" />
            <Input
              ref={searchInputRef}
              placeholder="Tìm task... (bấm /)"
              value={filters.search}
              onChange={(e) => onFiltersChange({ search: e.target.value })}
              className="h-8.5 sm:h-9 w-36 sm:w-56 pl-8 text-xs bg-surface border-line focus:border-accent rounded-xl"
            />
          </div>

          {/* Sprint Filter */}
          <Dropdown
            value={filters.sprint}
            options={sprintOptions}
            onChange={(e) => onFiltersChange({ sprint: e.value })}
            filter={isMulti}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Assignee Filter */}
          <Dropdown
            value={filters.assignee}
            options={assigneeOptions}
            onChange={(e) => onFiltersChange({ assignee: e.value })}
            filter={isMulti}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Status Filter */}
          <Dropdown
            value={filters.status}
            options={STATUS_OPTIONS}
            onChange={(e) => onFiltersChange({ status: e.value })}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Priority Filter */}
          <Dropdown
            value={filters.priority}
            options={PRIORITY_OPTIONS}
            onChange={(e) => onFiltersChange({ priority: e.value })}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Time Filter */}
          <Dropdown
            value={filters.time}
            options={TIME_OPTIONS}
            onChange={(e) => onFiltersChange({ time: e.value })}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />

          {/* Type Filter */}
          <Dropdown
            value={filters.type}
            options={TYPE_OPTIONS}
            onChange={(e) => onFiltersChange({ type: e.value })}
            className="p-inputtext-sm h-8.5 sm:h-9 text-xs bg-surface border border-line rounded-xl"
          />
        </div>

        {/* Sorting & Clear Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {listControls}

          <div className="flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5">
            <Dropdown
              value={sortBy}
              options={view === "list" ? LIST_SORT_OPTIONS : SORT_OPTIONS}
              onChange={(e) => onSortChange(e.value, sortOrder)}
              className="p-inputtext-sm h-6 sm:h-6.5 text-[11px] sm:text-xs bg-surface border-none rounded"
            />

            {sortBy !== "MANUAL" && (
              <button
                onClick={() => onSortChange(sortBy, sortOrder === "asc" ? "desc" : "asc")}
                className="h-6 sm:h-6.5 px-1 sm:px-1.5 rounded hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer flex items-center text-[11px]"
                title={sortOrder === "asc" ? "Tăng dần" : "Giảm dần"}
              >
                <ArrowUpDown className="h-3 w-3" />
              </button>
            )}
          </div>

          {activeFilterCount > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={onResetFilters}
              className="h-8.5 sm:h-9 px-2 sm:px-2.5 text-xs text-amber-600 hover:text-amber-700 hover:bg-amber-500/15 flex items-center gap-1.5 font-semibold rounded-xl"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Xóa lọc ({activeFilterCount})</span>
              <span className="sm:hidden">({activeFilterCount})</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter & Sorting Control Toolbar — Mobile compact trigger (< sm) */}
      <div className="flex sm:hidden items-center gap-2 border-b border-line bg-surface/50 px-2.5 py-1.5 shrink-0">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted pointer-events-none z-10" />
          <Input
            placeholder="Tìm task..."
            value={filters.search}
            onChange={(e) => onFiltersChange({ search: e.target.value })}
            className="h-8 w-full pl-8 text-[11px] bg-surface border-line focus:border-accent"
          />
        </div>
        <ViewSwitch value={view} onChange={onViewChange} compact />
        <button
          type="button"
          onClick={onOpenMobileFilter}
          className="relative h-8 w-8 shrink-0 flex items-center justify-center rounded-lg border border-line bg-surface hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer transition-colors"
          title="Bộ lọc & sắp xếp"
        >
          <Filter className="h-4 w-4" />
          {activeFilterCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-accent text-[9px] font-bold text-white flex items-center justify-center ring-2 ring-background">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
// Bottom sheet bộ lọc & sắp xếp (mobile < sm)
// -----------------------------------------------------------------------------
export function BoardMobileFilterSheet({
  view,
  open,
  onClose,
  filters,
  onFiltersChange,
  sprintOptions,
  assigneeOptions,
  sortBy,
  sortOrder,
  onSortChange,
  activeFilterCount,
  onResetFilters,
  extra,
}: {
  view: BoardView;
  open: boolean;
  onClose: () => void;
  filters: BoardFilters;
  onFiltersChange: (patch: Partial<BoardFilters>) => void;
  sprintOptions: FilterOption[];
  assigneeOptions: FilterOption[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSortChange: (by: SortBy, order: SortOrder) => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  extra?: ReactNode; // slot: mục "Nhóm theo" ở chế độ Danh sách
}) {
  if (!open) return null;
  return (
    <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border-t border-line rounded-t-2xl p-4 max-h-[85vh] overflow-y-auto space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <Filter className="h-4 w-4 text-accent" />
            Bộ lọc &amp; Sắp xếp
          </h3>
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted hover:bg-surface-2 hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Dropdown
            value={filters.sprint}
            options={sprintOptions}
            onChange={(e) => onFiltersChange({ sprint: e.value })}
            className="col-span-2 h-10 text-xs bg-surface border border-line rounded-lg"
          />

          <Dropdown
            value={filters.assignee}
            options={assigneeOptions}
            onChange={(e) => onFiltersChange({ assignee: e.value })}
            className="h-10 text-xs bg-surface border border-line rounded-lg"
          />

          <Dropdown
            value={filters.status}
            options={STATUS_OPTIONS}
            onChange={(e) => onFiltersChange({ status: e.value })}
            className="h-10 text-xs bg-surface border border-line rounded-lg"
          />

          <Dropdown
            value={filters.priority}
            options={PRIORITY_OPTIONS}
            onChange={(e) => onFiltersChange({ priority: e.value })}
            className="h-10 text-xs bg-surface border border-line rounded-lg"
          />

          <Dropdown
            value={filters.time}
            options={TIME_OPTIONS}
            onChange={(e) => onFiltersChange({ time: e.value })}
            className="h-10 text-xs bg-surface border border-line rounded-lg"
          />

          <Dropdown
            value={filters.type}
            options={TYPE_OPTIONS}
            onChange={(e) => onFiltersChange({ type: e.value })}
            className="h-10 text-xs bg-surface border border-line rounded-lg"
          />
        </div>

        {extra}

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-muted">Sắp xếp theo</span>
          <div className="flex items-center gap-2">
            <Dropdown
              value={sortBy}
              options={view === "list" ? LIST_SORT_OPTIONS : SORT_OPTIONS}
              onChange={(e) => onSortChange(e.value, sortOrder)}
              className="h-10 flex-1 text-xs bg-surface border border-line rounded-lg"
            />

            {sortBy !== "MANUAL" && (
              <button
                onClick={() => onSortChange(sortBy, sortOrder === "asc" ? "desc" : "asc")}
                className="h-10 w-10 shrink-0 rounded-lg border border-line bg-surface hover:bg-surface-2 text-muted hover:text-foreground cursor-pointer flex items-center justify-center"
                title={sortOrder === "asc" ? "Tăng dần" : "Giảm dần"}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {activeFilterCount > 0 && (
            <Button
              variant="outline"
              onClick={onResetFilters}
              className="flex-1 h-10 text-xs font-semibold text-amber-600 border-amber-500/30 hover:bg-amber-500/15 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Xóa lọc ({activeFilterCount})
            </Button>
          )}
          <Button onClick={onClose} className="flex-1 h-10 text-xs font-bold bg-accent hover:bg-accent/90 text-white">
            Áp dụng
          </Button>
        </div>
      </div>
    </div>
  );
}
