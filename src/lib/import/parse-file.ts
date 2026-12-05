import {
  IMPORT_LIMITS,
  SPRINT_COLUMNS,
  TASK_COLUMNS,
  cellText,
  mapHeaderRow,
  normalizeName,
  type CellValue,
  type SprintColumnKey,
  type TaskColumnKey,
} from "@/lib/import/mapping";
import { checkImportLimits, type RawSprintRow, type RawTaskRow } from "@/lib/import/validate";

// =============================================================================
// Đọc file .xlsx / .csv ở TRÌNH DUYỆT -> các dòng thô (giữ số dòng gốc trong file).
// .xlsx đọc bằng exceljs (import động để không nặng bundle Board); .csv tự phân tích (chỉ chứa Task).
// =============================================================================

export type ParsedImportFile = {
  fileName: string;
  kind: "xlsx" | "csv";
  sprints: RawSprintRow[];
  tasks: RawTaskRow[];
};

/** Lỗi file hiển thị thẳng cho người dùng (copy theo spec) */
export class ImportFileError extends Error {}

const SHEET_TASKS = "Tasks";
const SHEET_SPRINTS = "Sprints";

/** Kiểm tra đuôi + dung lượng trước khi đọc */
export function checkImportFile(file: File): void {
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext !== "xlsx" && ext !== "csv") {
    throw new ImportFileError("File không đúng định dạng. Chỉ hỗ trợ .xlsx hoặc .csv.");
  }
  if (file.size > IMPORT_LIMITS.maxFileBytes) {
    const mb = (file.size / 1024 / 1024).toFixed(1).replace(".", ",");
    throw new ImportFileError(`File vượt quá 5MB (hiện ${mb}MB). Hãy tách thành nhiều file nhỏ hơn.`);
  }
}

export async function parseImportFile(file: File): Promise<ParsedImportFile> {
  checkImportFile(file);
  const isCsv = file.name.toLowerCase().endsWith(".csv");
  const result = isCsv ? await parseCsvFile(file) : await parseXlsxFile(file);

  if (result.tasks.length === 0 && result.sprints.length === 0) {
    throw new ImportFileError("File không có dòng dữ liệu nào.");
  }
  const limitError = checkImportLimits(result.tasks.length, result.sprints.length);
  if (limitError) throw new ImportFileError(limitError);
  return result;
}

// -----------------------------------------------------------------------------
// Dựng dòng thô từ bảng 2 chiều (dòng 1 = tiêu đề)
// -----------------------------------------------------------------------------
function rowsFromTable<K extends string>(
  sheetName: string,
  table: { row: number; cells: CellValue[] }[],
  columns: readonly { key: K; header: string; required: boolean; aliases: readonly string[] }[]
): ({ row: number } & Partial<Record<K, CellValue>>)[] {
  const header = table[0];
  if (!header) return [];
  const { index, missing } = mapHeaderRow(header.cells.map((c) => cellText(c)), columns);
  if (missing.length) {
    throw new ImportFileError(
      `Sheet «${sheetName}» thiếu cột bắt buộc «${missing[0]}». Không sửa dòng tiêu đề của file mẫu.`
    );
  }
  const rows: ({ row: number } & Partial<Record<K, CellValue>>)[] = [];
  for (const line of table.slice(1)) {
    const item = { row: line.row } as { row: number } & Partial<Record<K, CellValue>>;
    let hasValue = false;
    for (const col of columns) {
      const pos = index[col.key];
      if (pos === undefined) continue;
      const value = line.cells[pos] ?? null;
      (item as Record<string, unknown>)[col.key] = value;
      if (cellText(value) !== "") hasValue = true;
    }
    // Dòng trống hoàn toàn -> bỏ qua
    if (hasValue) rows.push(item);
  }
  return rows;
}

// -----------------------------------------------------------------------------
// .xlsx
// -----------------------------------------------------------------------------
// Giá trị ô exceljs -> chuỗi / số. Ô kiểu Ngày -> "dd/mm/yyyy" (exceljs trả Date theo UTC)
function excelCellValue(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return `${String(value.getUTCDate()).padStart(2, "0")}/${String(value.getUTCMonth() + 1).padStart(2, "0")}/${value.getUTCFullYear()}`;
  }
  if (typeof value === "object") {
    const v = value as {
      richText?: { text: string }[];
      result?: unknown;
      formula?: string;
      text?: unknown;
      error?: string;
    };
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if ("result" in v || "formula" in v) return excelCellValue(v.result);
    if (v.text !== undefined) return excelCellValue(v.text);
    if (v.error) return v.error; // "#DIV/0!"… -> validate.ts báo lỗi theo dòng
  }
  return String(value);
}

async function parseXlsxFile(file: File): Promise<ParsedImportFile> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new ImportFileError("Không đọc được file. File có thể bị hỏng hoặc đang đặt mật khẩu.");
  }

  const findSheet = (name: string) => wb.worksheets.find((ws) => normalizeName(ws.name) === normalizeName(name));
  const tasksSheet = findSheet(SHEET_TASKS);
  const sprintsSheet = findSheet(SHEET_SPRINTS);
  if (!tasksSheet && !sprintsSheet) {
    throw new ImportFileError("Không tìm thấy sheet «Tasks» hoặc «Sprints». Hãy dùng file mẫu của KZTEK.");
  }

  const toTable = (ws: NonNullable<typeof tasksSheet>) => {
    const table: { row: number; cells: CellValue[] }[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const cells: CellValue[] = [];
      // row.values là mảng 1-based
      const values = row.values as unknown[];
      for (let c = 1; c < values.length; c++) cells[c - 1] = excelCellValue(values[c]);
      // Dòng tiêu đề luôn là dòng 1 của sheet
      if (table.length === 0 && rowNumber !== 1) table.push({ row: 1, cells: [] });
      table.push({ row: rowNumber, cells });
    });
    return table;
  };

  return {
    fileName: file.name,
    kind: "xlsx",
    sprints: sprintsSheet
      ? (rowsFromTable<SprintColumnKey>(SHEET_SPRINTS, toTable(sprintsSheet), SPRINT_COLUMNS) as RawSprintRow[])
      : [],
    tasks: tasksSheet ? (rowsFromTable<TaskColumnKey>(SHEET_TASKS, toTable(tasksSheet), TASK_COLUMNS) as RawTaskRow[]) : [],
  };
}

// -----------------------------------------------------------------------------
// .csv (chỉ chứa Task, cột giống sheet Tasks). Tự nhận dấu phân cách , hoặc ;
// -----------------------------------------------------------------------------
const SEP_LINE = /^sep=(.)$/i; // dòng khai báo dấu phân cách của Excel

// Dấu phân cách = ký tự xuất hiện nhiều nhất ngoài ngoặc kép ở dòng tiêu đề; null = file chỉ có 1 cột
function detectDelimiter(firstLine: string): string | null {
  const sep = SEP_LINE.exec(firstLine);
  if (sep) return sep[1];
  const outside = firstLine.replace(/"[^"]*"/g, "");
  let best: string | null = null;
  let bestCount = 0;
  for (const d of [",", ";", "\t"]) {
    const count = outside.split(d).length - 1;
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

export function parseCsvText(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(src.split(/\r\n|\r|\n/, 1)[0] ?? "");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let atStart = true; // dấu " chỉ mở ngoặc khi đứng đầu ô (Màn hình 24" Dell là chữ thường)
  let quoteRow = 0;
  const endField = () => {
    row.push(field);
    field = "";
    atStart = true;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch !== '"') field += ch;
      else if (src[i + 1] === '"') {
        field += '"';
        i++;
      } else inQuotes = false;
    } else if (ch === '"' && atStart) {
      inQuotes = true;
      atStart = false;
      quoteRow = rows.length + 1;
    } else if (ch === delimiter) endField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endField();
      rows.push(row);
      row = [];
    } else {
      field += ch;
      atStart = false;
    }
  }
  if (inQuotes) {
    throw new ImportFileError(`File CSV có dấu ngoặc kép (") chưa đóng ở dòng ${quoteRow}. Hãy sửa rồi chọn lại file.`);
  }
  if (field !== "" || row.length) {
    endField();
    rows.push(row);
  }
  return rows;
}

async function parseCsvFile(file: File): Promise<ParsedImportFile> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new ImportFileError("Không đọc được file. File có thể bị hỏng hoặc đang đặt mật khẩu.");
  }
  const lines = parseCsvText(text).map((cells, i) => ({ row: i + 1, cells: cells as CellValue[] }));
  // Bỏ dòng "sep=;" nhưng giữ đúng số dòng của file
  const table = SEP_LINE.test(text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/, 1)[0]) ? lines.slice(1) : lines;
  return {
    fileName: file.name,
    kind: "csv",
    sprints: [],
    tasks: rowsFromTable<TaskColumnKey>(SHEET_TASKS, table, TASK_COLUMNS) as RawTaskRow[],
  };
}
