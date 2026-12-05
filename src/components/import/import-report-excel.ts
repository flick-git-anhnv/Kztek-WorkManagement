import type { Workbook } from "exceljs";
import type { ImportApiResponse } from "@/lib/import/validate";
import {
  BORDER,
  NAVY,
  NAVY_LIGHT,
  ORANGE,
  ORANGE_LIGHT,
  FONT_NAME,
  FONT_SIZE,
  addLogoRow,
  addPlainLine,
  addReportTitle,
  downloadWorkbook,
  finishListSheet,
  hideGridlines,
  setColumnWidths,
  styleDataRows,
  styleHeaderRow,
  styleSectionRow,
  type ColKind,
} from "@/components/reports/excel-common";

// Báo cáo kết quả Import (3 sheet: Tổng hợp / Chi tiết / Trùng lặp) — số liệu khớp thông báo chuông & màn Kết quả

export type ImportRowLabel = "Tạo mới" | "Dùng lại" | "Cảnh báo" | "Trùng" | "Lỗi";

/** Nhãn kết quả của 1 dòng (dùng chung bảng xem trước và báo cáo) */
export function importRowLabel(row: { result: string; warn: boolean }): ImportRowLabel {
  if (row.result === "ERROR") return "Lỗi";
  if (row.result === "DUP") return "Trùng";
  if (row.warn) return "Cảnh báo";
  if (row.result === "REUSE") return "Dùng lại";
  return "Tạo mới";
}

const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

const pad = (n: number) => String(n).padStart(2, "0");
const fmtDateTime = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

async function addSummarySheet(wb: Workbook, result: ImportApiResponse, meta: { importerName?: string; importedAt: Date }) {
  const ws = wb.addWorksheet("Tổng hợp", { properties: { tabColor: { argb: NAVY } } });
  const cols = 7;
  setColumnWidths(ws, [14, 12, 12, 18, 20, 10, 12]);
  hideGridlines(ws);

  // Logo KZTEK góc trên trái (không đổi tỉ lệ)
  await addLogoRow(wb, ws);
  addReportTitle(ws, "BÁO CÁO IMPORT SPRINT & TASK", cols);
  addPlainLine(ws, `Dự án: ${result.project.key} — ${result.project.name}      File: ${result.fileName}`, cols);
  addPlainLine(ws, `Người import: ${meta.importerName || "—"}      Thời gian: ${fmtDateTime(meta.importedAt)}`, cols);
  ws.addRow([]);

  const s = result.summary.sprints;
  const t = result.summary.tasks;
  const header = ws.addRow(["Đối tượng", "Tạo mới", "Dùng lại", "Trùng trong file", "Trùng với dữ liệu", "Lỗi", "Cảnh báo"]);
  styleHeaderRow(ws, header.number, 1, cols);
  const start = ws.rowCount + 1;
  ws.addRow(["Sprint", s.created, s.reused, s.dupFile, "—", s.errors, s.warnings]);
  ws.addRow(["Task", t.created, "—", t.dupFile, t.dupExisting, t.errors, t.warnings]);
  styleDataRows(ws, start, ws.rowCount, ["text", "number", "number", "number", "number", "number", "number"]);
  for (let r = start; r <= ws.rowCount; r++) {
    for (let c = 2; c <= cols; c++) ws.getCell(r, c).alignment = { vertical: "middle", horizontal: "center" };
    ws.getCell(r, 1).font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: NAVY } };
  }
  ws.addRow([]);

  const notes: string[] = [];
  if (result.summary.labelsCreated) notes.push(`Đã tạo ${result.summary.labelsCreated} nhãn mới`);
  if (t.unassigned) notes.push(`${t.unassigned} task chưa có người thực hiện`);
  if (result.summary.assignedUsers) notes.push(`Đã giao việc cho ${result.summary.assignedUsers} người khác`);
  styleSectionRow(ws, `Ghi chú: ${[...notes, "dòng Cảnh báo đã tính trong Tạo mới / Dùng lại"].join(" · ")}`, cols);
}

function addDetailSheet(wb: Workbook, result: ImportApiResponse, taskUrl: (taskId: string) => string) {
  const ws = wb.addWorksheet("Chi tiết", { properties: { tabColor: { argb: ORANGE } } });
  const heads = ["Sheet", "Dòng", "Tên", "Kết quả", "Mã", "Lý do", "Mã task"];
  const kinds: ColKind[] = ["center", "number", "text", "center", "code", "text", "code"];
  setColumnWidths(ws, [10, 8, 45, 14, 18, 60, 12]);
  ws.addRow(heads);

  const links: { row: number; url: string }[] = [];
  const rows = [
    ...result.sprints.map((s) => ({ ...s, label: s.name, taskId: undefined as string | undefined, taskKey: undefined as string | undefined })),
    ...result.tasks.map((t) => ({
      ...t,
      label: t.title,
      taskId: t.taskId ?? t.existingTask?.id,
      taskKey: t.taskKey ?? t.existingTask?.key,
    })),
  ];
  for (const r of rows) {
    const added = ws.addRow([
      r.sheet,
      r.row,
      r.label,
      importRowLabel(r),
      r.code && r.code !== "INVALID" ? r.code : "",
      r.issues.map((i) => i.message).join("\n"),
      r.taskKey ?? "",
    ]);
    if (r.taskId && r.taskKey) links.push({ row: added.number, url: taskUrl(r.taskId) });
  }
  styleDataRows(ws, 2, ws.rowCount, kinds);
  styleHeaderRow(ws, 1, 1, heads.length);

  // Tô màu theo kết quả: Dùng lại #B8B3D6, Cảnh báo #FFAA80, Trùng #CBCBCB, Lỗi chữ cam đậm
  for (let r = 2; r <= ws.rowCount; r++) {
    const cell = ws.getCell(r, 4);
    if (cell.value === "Dùng lại") cell.fill = solid(NAVY_LIGHT);
    else if (cell.value === "Cảnh báo") cell.fill = solid(ORANGE_LIGHT);
    else if (cell.value === "Trùng") cell.fill = solid(BORDER);
    else if (cell.value === "Lỗi") cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, color: { argb: ORANGE } };
  }
  // Mã task là link tới task trên Board
  for (const l of links) {
    const cell = ws.getCell(l.row, 7);
    cell.value = { text: String(cell.value ?? ""), hyperlink: l.url };
    cell.font = { name: FONT_NAME, size: FONT_SIZE, bold: true, underline: true, color: { argb: ORANGE } };
  }
  finishListSheet(ws, heads.length);
}

function addDuplicateSheet(wb: Workbook, result: ImportApiResponse) {
  const ws = wb.addWorksheet("Trùng lặp", { properties: { tabColor: { argb: NAVY } } });
  const heads = ["Loại trùng", "Sheet", "Dòng", "Tên trong file", "Trùng với", "Mã task cũ / Dòng gốc"];
  const kinds: ColKind[] = ["text", "center", "number", "text", "text", "code"];
  setColumnWidths(ws, [24, 10, 8, 45, 40, 20]);
  ws.addRow(heads);

  const sprintByRow = new Map(result.sprints.map((s) => [s.row, s]));
  const taskByRow = new Map(result.tasks.map((t) => [t.row, t]));
  for (const s of result.sprints) {
    if (s.code === "SPRINT_DUP_FILE") {
      ws.addRow(["Sprint trùng trong file", s.sheet, s.row, s.name, sprintByRow.get(s.dupOfRow ?? 0)?.name ?? "", `Dòng ${s.dupOfRow}`]);
    } else if (s.code === "SPRINT_EXISTS") {
      ws.addRow(["Sprint đã có", s.sheet, s.row, s.name, `Sprint «${s.name}» trong dự án (dùng lại)`, ""]);
    }
  }
  for (const t of result.tasks) {
    if (t.code === "TASK_EXISTS" && t.existingTask) {
      ws.addRow(["Task đã có trong dự án", t.sheet, t.row, t.title, `Task ${t.existingTask.key}`, t.existingTask.key]);
    } else if (t.code === "TASK_DUP_FILE") {
      ws.addRow(["Trùng trong file", t.sheet, t.row, t.title, taskByRow.get(t.dupOfRow ?? 0)?.title ?? "", `Dòng ${t.dupOfRow}`]);
    }
  }
  if (ws.rowCount === 1) {
    const row = ws.addRow(["Không có dữ liệu trùng"]);
    ws.mergeCells(row.number, 1, row.number, heads.length);
  }
  styleDataRows(ws, 2, ws.rowCount, kinds);
  styleHeaderRow(ws, 1, 1, heads.length);
  finishListSheet(ws, heads.length);
}

/** Tạo & tải báo cáo .xlsx; trả về tên file: bao-cao-import_{KEY}_{yyyyMMdd-HHmm}.xlsx */
export async function exportImportReport(
  result: ImportApiResponse,
  meta: { importerName?: string; origin: string }
): Promise<string> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "KZTEK Work Manager";
  wb.created = new Date();

  const importedAt = new Date(result.importedAt);
  await addSummarySheet(wb, result, { importerName: meta.importerName, importedAt });
  addDetailSheet(wb, result, (taskId) => `${meta.origin}/board?projects=${result.project.id}&taskId=${taskId}`);
  addDuplicateSheet(wb, result);

  const stamp = `${importedAt.getFullYear()}${pad(importedAt.getMonth() + 1)}${pad(importedAt.getDate())}-${pad(importedAt.getHours())}${pad(importedAt.getMinutes())}`;
  const fileName = `bao-cao-import_${result.project.key}_${stamp}.xlsx`;
  await downloadWorkbook(wb, fileName);
  return fileName;
}
