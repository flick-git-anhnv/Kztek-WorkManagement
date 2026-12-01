import type { Cell, Workbook, Worksheet } from "exceljs";
import { PRIORITY_LABELS, STATUS_LABELS, type TaskDetail } from "./types";

// Phần dùng chung cho các file Excel xuất từ trang Báo cáo & Thống kê công việc (màu thương hiệu KZTEK)
export const NAVY = "FF251C53";
export const ORANGE = "FFF05922";
export const ORANGE_LIGHT = "FFFFAA80";
export const NAVY_LIGHT = "FFB8B3D6"; // nhãn "key" ở khối Tổng quan
export const ROW_ALT = "FFF4F2FA"; // dòng dữ liệu chẵn (rất nhạt từ Navy nhạt)
export const BORDER = "FFCBCBCB";
export const WHITE = "FFFFFFFF";
export const BLACK = "FF000000";

export const FONT_NAME = "Calibri";
export const FONT_SIZE = 11;
export const NUM_FMT = "#,##0";
export const PCT_FMT = '0"%"'; // dữ liệu đã là 0-100
export const DATE_FMT = "dd/mm/yyyy";

export const HEADER_HEIGHT = 30;
export const ROW_HEIGHT = 20;
const LINE_HEIGHT = 15;

export const border = {
  top: { style: "thin" as const, color: { argb: BORDER } },
  left: { style: "thin" as const, color: { argb: BORDER } },
  bottom: { style: "thin" as const, color: { argb: BORDER } },
  right: { style: "thin" as const, color: { argb: BORDER } },
};

/** Loại cột -> căn lề + định dạng: text trái, code/center/date giữa, number/percent phải */
export type ColKind = "text" | "code" | "number" | "percent" | "date" | "center";

const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

/** Viền mảnh xám #CBCBCB đủ 4 cạnh cho mọi ô (kể cả ô trống) trong vùng */
export function applyBorders(ws: Worksheet, r1: number, c1: number, r2: number, c2: number) {
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = border;
}

export function setColumnWidths(ws: Worksheet, widths: number[]) {
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

const cellLen = (v: unknown): number => {
  if (v === null || v === undefined) return 0;
  if (v instanceof Date) return 10;
  return String(v).split("\n").reduce((m, l) => Math.max(m, l.length), 0);
};

/** Chỉnh độ rộng cột theo nội dung (header + dữ liệu), kẹp trong [min, max] của từng cột */
export function fitColumnWidths(ws: Worksheet, limits: [number, number][], headerRow = 1) {
  limits.forEach(([min, max], i) => {
    const col = i + 1;
    let len = 0;
    for (let r = headerRow; r <= ws.rowCount; r++) len = Math.max(len, cellLen(ws.getCell(r, col).value));
    ws.getColumn(col).width = Math.min(max, Math.max(min, len + 3));
  });
}

// Số dòng ước lượng của 1 đoạn text khi wrap trong cột rộng `width`
const countLines = (text: string, width: number) =>
  text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 1.1) / Math.max(1, width - 3))), 0);

/** Dòng tiêu đề bảng: nền Navy, chữ trắng đậm, căn giữa, có viền */
export function styleHeaderRow(ws: Worksheet, rowNumber: number, fromCol = 1, toCol = ws.columnCount) {
  const row = ws.getRow(rowNumber);
  for (let c = fromCol; c <= toCol; c++) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: WHITE } };
    cell.fill = solid(NAVY);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
  }
  row.height = HEADER_HEIGHT;
}

/** Thêm dòng section (nền Cam, chữ trắng đậm, gộp ngang toàn bảng, viền đủ cạnh từng ô) */
export function styleSectionRow(ws: Worksheet, text: string, cols: number) {
  const row = ws.addRow([text]);
  for (let c = 1; c <= cols; c++) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: WHITE } };
    cell.fill = solid(ORANGE);
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1, wrapText: true };
    cell.border = border;
  }
  ws.mergeCells(row.number, 1, row.number, cols); // style trước khi merge -> ô con được copy đủ style/viền
  const w = Array.from({ length: cols }, (_, i) => ws.getColumn(i + 1).width ?? 10).reduce((a, b) => a + b, 0);
  row.height = Math.max(HEADER_HEIGHT - 6, countLines(text, w) * LINE_HEIGHT + 5);
  return row;
}

const KIND_ALIGN: Record<ColKind, { horizontal: "left" | "center" | "right"; indent?: number; wrapText?: boolean }> = {
  text: { horizontal: "left", indent: 1, wrapText: true },
  code: { horizontal: "center" },
  number: { horizontal: "right" },
  percent: { horizontal: "right" },
  date: { horizontal: "center" },
  center: { horizontal: "center" },
};

/** Style 1 ô dữ liệu theo loại cột; `index` 0-based, lẻ (dòng chẵn thứ 2, 4…) nền #F4F2FA */
export function styleDataCell(cell: Cell, kind: ColKind, index: number) {
  cell.font = { name: FONT_NAME, size: FONT_SIZE, color: { argb: BLACK } };
  cell.alignment = { vertical: "middle", ...KIND_ALIGN[kind] };
  cell.fill = solid(index % 2 === 1 ? ROW_ALT : WHITE);
  cell.border = border;
  if (kind === "number") cell.numFmt = NUM_FMT;
  else if (kind === "percent") cell.numFmt = PCT_FMT;
  else if (kind === "date") cell.numFmt = DATE_FMT;
}

/** Style các dòng dữ liệu [from..to] theo `kinds` (theo thứ tự cột); cao tối thiểu 20, tự tăng khi wrap */
export function styleDataRows(ws: Worksheet, from: number, to: number, kinds: ColKind[]) {
  for (let r = from; r <= to; r++) {
    const row = ws.getRow(r);
    let lines = 1;
    kinds.forEach((k, i) => {
      const cell = row.getCell(i + 1);
      styleDataCell(cell, k, r - from);
      if (k === "text" && typeof cell.value === "string") lines = Math.max(lines, countLines(cell.value, ws.getColumn(i + 1).width ?? 10));
    });
    row.height = Math.max(ROW_HEIGHT, lines * LINE_HEIGHT + 5);
  }
}

/** Ô cảnh báo / quá hạn: nền Cam nhạt, chữ Navy đậm (giữ nguyên căn lề, viền) */
export function styleWarnCell(cell: Cell) {
  cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: NAVY } };
  cell.fill = solid(ORANGE_LIGHT);
}

/** Chữ đậm (đen) cho ô trạng thái / ưu tiên — không tô màu */
export function styleBoldCell(cell: Cell) {
  cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: BLACK } };
}

/** Tiêu đề báo cáo: gộp ngang, Navy đậm cỡ 16, căn trái */
export function addReportTitle(ws: Worksheet, text: string, cols: number) {
  const row = ws.addRow([text]);
  ws.mergeCells(row.number, 1, row.number, cols);
  row.getCell(1).font = { name: FONT_NAME, size: 16, bold: true, color: { argb: NAVY } };
  row.getCell(1).alignment = { vertical: "middle", horizontal: "left" };
  row.height = 28;
}

/** Dòng chú thích thường (vd: "Xuất lúc"): căn trái, không viền */
export function addPlainLine(ws: Worksheet, text: string, cols: number) {
  const row = ws.addRow([text]);
  ws.mergeCells(row.number, 1, row.number, cols);
  row.getCell(1).font = { name: FONT_NAME, size: FONT_SIZE, color: { argb: BLACK } };
  row.getCell(1).alignment = { vertical: "middle", horizontal: "left" };
  row.height = ROW_HEIGHT;
}

/** Khối "nhãn - giá trị": nhãn nền #B8B3D6 chữ Navy đậm; giá trị gộp ngang hết các cột còn lại, chữ đen nền trắng */
export function addKeyValueRows(ws: Worksheet, rows: [string, string][], cols: number) {
  const valueWidth = Array.from({ length: cols - 1 }, (_, i) => ws.getColumn(i + 2).width ?? 10).reduce((a, b) => a + b, 0);
  for (const [k, v] of rows) {
    const row = ws.addRow([k, v]);
    const key = row.getCell(1);
    key.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: NAVY } };
    key.fill = solid(NAVY_LIGHT);
    key.alignment = { vertical: "middle", horizontal: "left", indent: 1, wrapText: true };
    for (let c = 2; c <= cols; c++) {
      const cell = row.getCell(c);
      cell.font = { name: FONT_NAME, size: FONT_SIZE, color: { argb: BLACK } };
      cell.fill = solid(WHITE);
      cell.alignment = { vertical: "middle", horizontal: "left", indent: 1, wrapText: true };
    }
    applyBorders(ws, row.number, 1, row.number, cols);
    ws.mergeCells(row.number, 2, row.number, cols);
    row.height = Math.max(ROW_HEIGHT, countLines(v, valueWidth) * LINE_HEIGHT + 5);
  }
}

/** Sheet "Tổng quan": ẩn gridlines */
export function hideGridlines(ws: Worksheet) {
  ws.views = [{ showGridLines: false }];
}

/** Sheet danh sách: freeze header, autoFilter, in ngang vừa khổ giấy */
export function finishListSheet(ws: Worksheet, cols: number) {
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
}

/**
 * Bảng chỉ số ở sheet Tổng quan: section + header + dữ liệu (theo `kinds`), trả về dòng dữ liệu đầu tiên.
 * Mọi bảng dùng chung style, tránh lặp ở từng file xuất.
 */
export function addTableBlock(ws: Worksheet, section: string, headers: string[], rows: (string | number | null)[][], kinds: ColKind[]) {
  styleSectionRow(ws, section, headers.length);
  const hdr = ws.addRow(headers);
  styleHeaderRow(ws, hdr.number, 1, headers.length);
  const start = ws.rowCount + 1;
  for (const r of rows) ws.addRow(r);
  styleDataRows(ws, start, ws.rowCount, kinds);
  return start;
}

/** Sheet danh sách thường (vd: Thành viên). `warnCol` (1-based): ô số > 0 tô cảnh báo Cam nhạt (vd: Quá hạn) */
export function addListSheet(
  wb: Workbook,
  name: string,
  headers: string[],
  rows: (string | number | null)[][],
  kinds: ColKind[],
  limits: [number, number][],
  warnCol?: number
) {
  const ws = wb.addWorksheet(name, { properties: { tabColor: { argb: NAVY } } });
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  fitColumnWidths(ws, limits);
  styleHeaderRow(ws, 1, 1, headers.length);
  styleDataRows(ws, 2, ws.rowCount, kinds);
  if (warnCol) {
    for (let r = 2; r <= ws.rowCount; r++) {
      const c = ws.getCell(r, warnCol);
      if (typeof c.value === "number" && c.value > 0) styleWarnCell(c);
    }
  }
  finishListSheet(ws, headers.length);
  return ws;
}

/** Chèn logo KZTEK vào góc trên trái (giữ nguyên tỉ lệ gốc); lỗi tải logo không chặn việc xuất file. */
export async function addLogoRow(wb: Workbook, ws: Worksheet) {
  const LOGO_H = 44;
  const logoRow = ws.addRow([]);
  logoRow.height = LOGO_H * 0.75 + 6;
  try {
    const res = await fetch("/Kztek_Logo.png");
    if (res.ok) {
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const w = Math.round((bmp.width / bmp.height) * LOGO_H);
      bmp.close();
      const imageId = wb.addImage({ buffer: await blob.arrayBuffer(), extension: "png" });
      ws.addImage(imageId, { tl: { col: 0.1, row: 0.1 }, ext: { width: w, height: LOGO_H } });
    }
  } catch {
    // bỏ qua logo
  }
}

// Ngày ghi dạng Date (để lọc/sắp xếp được trong Excel); null -> ô trống.
// tzOffsetMinutes: Excel hiển thị Date theo UTC nên cộng lệch múi giờ để ô hiện đúng ngày địa phương (0 = giữ UTC)
const toDate = (v: string | null | undefined, tzOffsetMinutes = 0) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : new Date(d.getTime() + tzOffsetMinutes * 60000);
};

/**
 * Sheet "Chi tiết task" đủ cột. `extraColumn` (tùy chọn) thêm 1 cột cuối (vd: chỉ số liên quan).
 */
export function addTaskDetailSheet(
  wb: Workbook,
  tasks: TaskDetail[],
  extraColumn?: { header: string; width: number; value: (t: TaskDetail) => string },
  // Cột "Ngày tạo" / "Hoàn thành" hiển thị theo giờ địa phương (phút lệch UTC); cột "Hạn" (lưu 00:00Z) giữ nguyên
  tzOffsetMinutes = 0
) {
  const ws = wb.addWorksheet("Chi tiết task", { properties: { tabColor: { argb: ORANGE } } });
  const heads = ["Mã", "Tiêu đề", "Dự án", "Trạng thái", "Ưu tiên", "Người nhận", "Nhóm", "Sprint", "Points", "Ngày tạo", "Hạn", "Hoàn thành", "Quá hạn", "Nhãn"];
  const kinds: ColKind[] = ["code", "text", "text", "center", "center", "text", "text", "text", "number", "date", "date", "date", "center", "text"];
  const limits: [number, number][] = [[10, 14], [30, 55], [18, 28], [13, 16], [11, 14], [18, 26], [14, 22], [14, 22], [10, 11], [12, 13], [12, 13], [12, 13], [10, 11], [18, 30]];
  if (extraColumn) {
    heads.push(extraColumn.header);
    kinds.push("text");
    limits.push([20, extraColumn.width]);
  }
  ws.addRow(heads);
  for (const t of tasks) {
    ws.addRow([
      t.code, t.title, t.projectName,
      STATUS_LABELS[t.status] ?? t.status, PRIORITY_LABELS[t.priority] ?? t.priority,
      t.assignee?.name ?? "Chưa gán", t.team?.name ?? "", t.sprint?.name ?? "",
      t.storyPoints ?? null, toDate(t.createdAt, tzOffsetMinutes), toDate(t.dueDate), toDate(t.completedAt, tzOffsetMinutes),
      t.isOverdue ? "Có" : "",
      (t.labels ?? []).map((l) => l.name).join(", "),
      ...(extraColumn ? [extraColumn.value(t)] : []),
    ]);
  }
  fitColumnWidths(ws, limits);
  styleHeaderRow(ws, 1, 1, kinds.length);
  styleDataRows(ws, 2, ws.rowCount, kinds);
  // Trạng thái / ưu tiên chỉ chữ đậm; task quá hạn: ô Hạn nền Cam nhạt, chữ Navy đậm
  for (let r = 2; r <= ws.rowCount; r++) {
    styleBoldCell(ws.getCell(r, 4));
    styleBoldCell(ws.getCell(r, 5));
    if (ws.getCell(r, 13).value === "Có") styleWarnCell(ws.getCell(r, 11));
  }
  finishListSheet(ws, kinds.length);
  return ws;
}

/** Ghi workbook ra file .xlsx và kích hoạt tải xuống ở trình duyệt. */
export async function downloadWorkbook(wb: Workbook, fileName: string) {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
