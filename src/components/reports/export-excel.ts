import { METRIC_LABELS, fmtDate, type MetricKey, type ReportData, type TaskDetail } from "./types";
import {
  NAVY, addKeyValueRows, addListSheet, addLogoRow, addPlainLine, addReportTitle, addTableBlock, addTaskDetailSheet,
  downloadWorkbook, hideGridlines, setColumnWidths, styleSectionRow,
} from "./excel-common";

export type ExportContext = {
  data: ReportData;
  tasks: TaskDetail[];
  truncated: boolean;
  total: number;
  from: string; // YYYY-MM-DD
  to: string;
};

/** Xuất báo cáo ra .xlsx đúng với bộ lọc đang áp dụng; trả về tên file. */
export async function exportReportExcel(ctx: ExportContext): Promise<string> {
  const ExcelJS = (await import("exceljs")).default;
  const { data, tasks } = ctx;
  const wb = new ExcelJS.Workbook();
  wb.creator = "KZTEK Work Manager";
  wb.created = new Date();

  // ===== Sheet 1: Tổng quan =====
  const ws1 = wb.addWorksheet("Tổng quan", { properties: { tabColor: { argb: NAVY } } });
  setColumnWidths(ws1, [32, 50, 14, 12]);
  hideGridlines(ws1);

  // Logo KZTEK góc trên trái
  await addLogoRow(wb, ws1);

  addReportTitle(ws1, `BÁO CÁO CÔNG VIỆC ${fmtDate(ctx.from)} – ${fmtDate(ctx.to)}`, 4);
  // Ghi chú bị cắt dữ liệu: đặt ngay dưới tiêu đề để không bị bỏ sót
  if (ctx.truncated) styleSectionRow(ws1, `Lưu ý: sheet "Chi tiết task" chỉ gồm ${tasks.length}/${ctx.total} task (giới hạn 2.000).`, 4);
  addPlainLine(ws1, `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`, 4);
  ws1.addRow([]);

  styleSectionRow(ws1, "Bộ lọc áp dụng", 4);
  const f = data.filters;
  const names = (ids: string[], list: { id: string; name: string }[]) =>
    ids.length ? ids.map((id) => list.find((x) => x.id === id)?.name ?? id).join(", ") : "Tất cả";
  addKeyValueRows(ws1, [
    ["Dự án", names(f.projectIds, data.options.projects)],
    ["Nhóm", names(f.teamIds, data.options.teams)],
    ["Thành viên", data.scope === "self" ? data.options.users.map((u) => u.name).join(", ") : names(f.userIds, data.options.users)],
    ["Kỳ báo cáo", `${fmtDate(ctx.from)} – ${fmtDate(ctx.to)}`],
  ], 4);
  ws1.addRow([]);

  const keys: MetricKey[] = ["completed", "created", "overdue", "inProgress", "inReview", "todo", "backlog", "open", "unassigned", "all"];
  const desc: Partial<Record<MetricKey, string>> = {
    completed: "Task hoàn thành trong kỳ",
    created: "Task tạo mới trong kỳ",
    overdue: "Chưa xong, đã quá hạn (tính đến hiện tại)",
    open: "Backlog + Chờ làm + Đang làm + Review",
    all: "Toàn bộ task trong phạm vi lọc",
  };
  addTableBlock(
    ws1, "Chỉ số", ["Chỉ số", "Mô tả", "Số task", "Points"],
    keys.map((k) => [METRIC_LABELS[k], desc[k] ?? "", data.metrics[k].count, data.metrics[k].points]),
    ["text", "text", "number", "number"]
  );

  // ===== Sheet 2: Thành viên =====
  addListSheet(
    wb, "Thành viên",
    ["Thành viên", "Email", "Nhóm", "Vai trò", "Tổng việc", "Tạo trong kỳ", "Hoàn thành trong kỳ", "Đang làm", "Review", "Chờ làm", "Quá hạn", "Points xong", "Tổng points", "Tỉ lệ hoàn thành (%)"],
    data.accountReports.map((m) => [
      m.name, m.email, m.team?.name ?? "", m.role,
      m.summary.totalAssigned, m.period.created, m.period.completed,
      m.summary.inProgress, m.summary.inReview, m.summary.todo, m.summary.overdueCount,
      m.summary.donePoints, m.summary.totalPoints, m.summary.completionRate,
    ]),
    ["text", "text", "text", "center", "number", "number", "number", "number", "number", "number", "number", "number", "number", "percent"],
    [[20, 32], [26, 40], [14, 24], [12, 16], [11, 13], [13, 15], [14, 22], [11, 13], [10, 12], [10, 12], [10, 12], [12, 14], [12, 14], [14, 22]],
    11
  );

  // ===== Sheet 3: Chi tiết task =====
  addTaskDetailSheet(wb, tasks);

  const fileName = `bao-cao_${ctx.from}_${ctx.to}.xlsx`;
  await downloadWorkbook(wb, fileName);
  return fileName;
}
