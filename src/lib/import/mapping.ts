import { PRIORITIES, STATUSES, TASK_TYPES } from "@/lib/constants";

// =============================================================================
// Ánh xạ nhãn tiếng Việt / mã tiếng Anh -> mã hệ thống, đọc ngày, chuẩn hoá tên.
// Hàm thuần (không phụ thuộc DOM / Node) — dùng chung client & server.
// =============================================================================

/** Giá trị 1 ô sau khi đọc file: chuỗi, số (Excel serial / story points) hoặc trống */
export type CellValue = string | number | null;

export const IMPORT_LIMITS = {
  maxTasks: 500,
  maxSprints: 50,
  maxFileBytes: 5 * 1024 * 1024,
  maxPayloadBytes: 8 * 1024 * 1024, // tổng dữ liệu gửi lên API
  maxLabelsPerTask: 20,
  maxSubtasksPerTask: 50,
  maxCellLength: 10000, // ô dài hơn: chỉ dòng đó bị lỗi
} as const;

/**
 * Chuẩn hoá NFC an toàn: normalize() tốn thời gian bình phương với chuỗi dấu tổ hợp liền nhau
 * (400.000 dấu ~ 1 phút, treo server) nên cắt còn 30 dấu liền nhau — chữ thật chỉ có vài dấu.
 */
function nfc(value: string): string {
  return value.replace(/(\p{M}{30})\p{M}+/gu, "$1").normalize("NFC");
}

/** Chuẩn hoá tên để so trùng: NFC, bỏ khoảng trắng thừa, không phân biệt hoa/thường */
export function normalizeName(value: string | null | undefined): string {
  return nfc(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

// Khoá tra cứu nhãn chọn từ danh sách: như normalizeName và coi "_" / "-" là khoảng trắng (IN_PROGRESS = in progress)
function lookupKey(value: string): string {
  return normalizeName(value.replace(/[_-]+/g, " "));
}

/** Ô -> chuỗi NFC đã trim ("" nếu trống). NFC để đếm độ dài đúng (file từ macOS thường là NFD) và lưu thống nhất */
export function cellText(value: CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  return nfc(String(value)).trim();
}

function buildLookup(entries: Record<string, string[]>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [code, aliases] of Object.entries(entries)) {
    for (const a of aliases) map.set(lookupKey(a), code);
  }
  return map;
}

// Nhận tên mới (constants.ts), tên cũ và mã tiếng Anh
const STATUS_LOOKUP = buildLookup({
  BACKLOG: [...labelsOf(STATUSES, "BACKLOG"), "Tồn đọng", "Backlog"],
  TODO: [...labelsOf(STATUSES, "TODO"), "Chờ làm", "To do", "Todo"],
  IN_PROGRESS: [...labelsOf(STATUSES, "IN_PROGRESS"), "Đang làm", "In progress", "Doing"],
  IN_REVIEW: [...labelsOf(STATUSES, "IN_REVIEW"), "Review", "In review", "Chờ duyệt", "Đang review"],
  DONE: [...labelsOf(STATUSES, "DONE"), "Xong", "Đã xong", "Done"],
});

const TYPE_LOOKUP = buildLookup({
  TASK: [...labelsOf(TASK_TYPES, "TASK"), "Task"],
  STORY: [...labelsOf(TASK_TYPES, "STORY"), "Story", "Feature"],
  BUG: [...labelsOf(TASK_TYPES, "BUG"), "Lỗi", "Bug"],
  EPIC: [...labelsOf(TASK_TYPES, "EPIC"), "Hạng mục lớn", "Epic"],
});

const PRIORITY_LOOKUP = buildLookup({
  LOW: [...labelsOf(PRIORITIES, "LOW"), "Low"],
  MEDIUM: [...labelsOf(PRIORITIES, "MEDIUM"), "Medium", "Trung binh"],
  HIGH: [...labelsOf(PRIORITIES, "HIGH"), "High"],
  URGENT: [...labelsOf(PRIORITIES, "URGENT"), "Urgent", "Khẩn"],
});

export const SPRINT_STATUSES = [
  { id: "PLANNING", label: "Lên kế hoạch" },
  { id: "ACTIVE", label: "Đang chạy" },
  { id: "COMPLETED", label: "Hoàn thành" },
] as const;

const SPRINT_STATUS_LOOKUP = buildLookup({
  PLANNING: ["Lên kế hoạch", "Kế hoạch", "Planning", "Planned"],
  ACTIVE: ["Đang chạy", "Active", "Running"],
  COMPLETED: ["Hoàn thành", "Đã xong", "Completed", "Done"],
});

function labelsOf(list: readonly { id: string; label: string }[], id: string): string[] {
  const item = list.find((x) => x.id === id);
  return item ? [item.label, item.id] : [id];
}

export function mapStatus(value: string): string | null {
  return STATUS_LOOKUP.get(lookupKey(value)) ?? null;
}
export function mapType(value: string): string | null {
  return TYPE_LOOKUP.get(lookupKey(value)) ?? null;
}
export function mapPriority(value: string): string | null {
  return PRIORITY_LOOKUP.get(lookupKey(value)) ?? null;
}
export function mapSprintStatus(value: string): string | null {
  return SPRINT_STATUS_LOOKUP.get(lookupKey(value)) ?? null;
}

export const statusLabel = (id: string) => STATUSES.find((s) => s.id === id)?.label ?? id;
export const typeLabel = (id: string) => TASK_TYPES.find((t) => t.id === id)?.label ?? id;
export const priorityLabel = (id: string) => PRIORITIES.find((p) => p.id === id)?.label ?? id;
export const sprintStatusLabel = (id: string) => SPRINT_STATUSES.find((s) => s.id === id)?.label ?? id;

// Danh sách giá trị hợp lệ (để ghi vào lý do lỗi)
export const STATUS_CHOICES = STATUSES.map((s) => s.label).join(" / ");
export const TYPE_CHOICES = TASK_TYPES.map((t) => t.label).join(" / ");
export const PRIORITY_CHOICES = [...PRIORITIES].reverse().map((p) => p.label).join(" / ");
export const SPRINT_STATUS_CHOICES = SPRINT_STATUSES.map((s) => s.label).join(" / ");

// ----------------------------------------------------------------------------
// Ngày: dd/mm/yyyy (cả d/m/yyyy, dấu - hoặc .), yyyy-mm-dd, số serial Excel.
// Trả về ISO "yyyy-mm-dd" (lưu DB = 00:00 UTC như form tạo task), null nếu không hợp lệ.
// ----------------------------------------------------------------------------
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
// Gõ nhầm số nhỏ (5, 2026) vào ô ngày thì Excel hiểu là ngày năm 1900–1905 -> coi là không hợp lệ
const MIN_YEAR = 2000;

function toIsoDate(y: number, m: number, d: number): string | null {
  if (y < MIN_YEAR || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  // Loại ngày không tồn tại (31/02 -> 03/03)
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseDateCell(value: CellValue | undefined): { iso: string | null; valid: boolean } {
  if (value === null || value === undefined || cellText(value) === "") return { iso: null, valid: true };

  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 1 || value > 2958465) return { iso: null, valid: false };
    const dt = new Date(EXCEL_EPOCH_MS + Math.floor(value) * 86400000);
    const iso = toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    return { iso, valid: iso !== null };
  }

  const s = value.trim();
  // Cho phép kèm giờ ("31/12/2026 00:00") — chỉ lấy phần ngày
  let m = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})(?: \d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
  if (m) {
    let y = Number(m[4]);
    if (m[4].length === 2) y += 2000;
    const iso = toIsoDate(y, Number(m[3]), Number(m[1]));
    return { iso, valid: iso !== null };
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (m) {
    const iso = toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
    return { iso, valid: iso !== null };
  }
  // Chuỗi số thuần (serial Excel lưu dạng text trong CSV)
  if (/^\d{4,6}$/.test(s)) return parseDateCell(Number(s));
  return { iso: null, valid: false };
}

/** "yyyy-mm-dd" -> "dd/mm/yyyy" để hiển thị */
export function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Story points: số nguyên 0–100; trống -> null */
export function parseStoryPoints(value: CellValue | undefined): { value: number | null; valid: boolean } {
  const text = cellText(value);
  if (text === "") return { value: null, valid: true };
  // Chữ số thường, chấp nhận phần thập phân bằng 0 ("5,0"); loại "0x10", "1e1"
  const n = typeof value === "number" ? value : /^\d+(?:[.,]0+)?$/.test(text) ? parseInt(text, 10) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 100) return { value: null, valid: false };
  return { value: n, valid: true };
}

/**
 * Tách danh sách: nhãn (dấu phẩy), subtasks (dấu chấm phẩy); bỏ phần tử rỗng.
 * Trả về null nếu nhiều hơn `max` phần tử — dừng ngay, không tách hết ô.
 */
export function splitList(value: CellValue | undefined, separator: "," | ";", max: number): string[] | null {
  const text = cellText(value);
  const items: string[] = [];
  for (let start = 0; start <= text.length; ) {
    const next = text.indexOf(separator, start);
    const end = next < 0 ? text.length : next;
    const item = text.slice(start, end).trim().replace(/\s+/g, " ");
    if (item) {
      if (items.length === max) return null;
      items.push(item);
    }
    start = end + 1;
  }
  return items;
}

// ----------------------------------------------------------------------------
// Tiêu đề cột: khớp theo tên đã chuẩn hoá (bỏ dấu * của cột bắt buộc)
// ----------------------------------------------------------------------------
export const SPRINT_COLUMNS = [
  { key: "name", header: "Tên sprint", required: true, aliases: ["Sprint", "Tên"] },
  { key: "goal", header: "Mục tiêu", required: false, aliases: ["Goal"] },
  { key: "startDate", header: "Ngày bắt đầu", required: false, aliases: ["Bắt đầu", "Start date"] },
  { key: "endDate", header: "Ngày kết thúc", required: false, aliases: ["Kết thúc", "End date"] },
  { key: "status", header: "Trạng thái", required: false, aliases: ["Status"] },
] as const;

export const TASK_COLUMNS = [
  { key: "title", header: "Tiêu đề", required: true, aliases: ["Title", "Tên công việc"] },
  { key: "description", header: "Mô tả", required: false, aliases: ["Description"] },
  { key: "type", header: "Loại", required: false, aliases: ["Type", "Loại task"] },
  { key: "status", header: "Trạng thái", required: false, aliases: ["Status"] },
  { key: "priority", header: "Ưu tiên", required: false, aliases: ["Priority", "Độ ưu tiên"] },
  { key: "storyPoints", header: "Story points", required: false, aliases: ["Points", "Story point", "SP"] },
  { key: "assignee", header: "Người thực hiện", required: false, aliases: ["Assignee", "Người nhận"] },
  { key: "sprint", header: "Sprint", required: false, aliases: [] },
  { key: "dueDate", header: "Hạn chót", required: false, aliases: ["Due date", "Hạn"] },
  { key: "labels", header: "Nhãn", required: false, aliases: ["Labels"] },
  { key: "subtasks", header: "Subtasks", required: false, aliases: ["Subtask", "Việc con"] },
  { key: "contactName", header: "Người liên hệ", required: false, aliases: ["Contact"] },
  { key: "contactPhone", header: "SĐT liên hệ", required: false, aliases: ["SĐT", "Số điện thoại", "Phone"] },
] as const;

export type SprintColumnKey = (typeof SPRINT_COLUMNS)[number]["key"];
export type TaskColumnKey = (typeof TASK_COLUMNS)[number]["key"];

/** Chuẩn hoá tiêu đề cột: bỏ dấu * và khoảng trắng thừa */
export function normalizeHeader(value: string): string {
  return normalizeName(value.replace(/\*/g, ""));
}

/**
 * Ánh xạ dòng tiêu đề -> vị trí cột. Trả về danh sách cột bắt buộc bị thiếu (theo tên hiển thị).
 */
export function mapHeaderRow<K extends string>(
  headers: string[],
  columns: readonly { key: K; header: string; required: boolean; aliases: readonly string[] }[]
): { index: Partial<Record<K, number>>; missing: string[] } {
  const normalized = headers.map((h) => normalizeHeader(h ?? ""));
  const index: Partial<Record<K, number>> = {};
  const missing: string[] = [];
  for (const col of columns) {
    const names = [col.header, ...col.aliases].map(normalizeHeader);
    const pos = normalized.findIndex((h) => names.includes(h));
    if (pos >= 0) index[col.key] = pos;
    else if (col.required) missing.push(col.header);
  }
  return { index, missing };
}
