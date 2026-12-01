import { DETAIL_LIMIT, type TaskDetail } from "./types";
import {
  NAVY, PCT_FMT, addKeyValueRows, addListSheet, addLogoRow, addPlainLine, addReportTitle, addTableBlock, addTaskDetailSheet,
  downloadWorkbook, hideGridlines, setColumnWidths, styleSectionRow,
} from "./excel-common";

export type StatsExportContext = {
  from: string; // ISO
  to: string; // ISO
  // Các dòng "Bộ lọc áp dụng": [nhãn, giá trị]
  filters: [string, string][];
  summary: {
    assigned: number;
    completed: number;
    inProgress: number;
    open: number;
    overdue: number;
    onTimeRate: number | null;
    completedOnTime: number;
    completedWithDue: number;
    completedPoints: number;
  };
  members: {
    name: string;
    title: string | null;
    assigned: number;
    completed: number;
    completedPoints: number;
    inProgress: number;
    open: number;
    overdue: number;
    onTimeRate: number | null;
  }[];
  tasks: TaskDetail[];
  truncated: boolean;
  total: number;
  // Phút lệch UTC của kỳ (VN = 420): ngày tạo / hoàn thành trong sheet chi tiết ghi theo giờ địa phương
  tzOffsetMinutes?: number;
};

// Khóa chỉ số -> nhãn tiếng Việt (API hiện trả sẵn nhãn; map này phòng khi trả khóa thô)
const METRIC_KEY_LABELS: Record<string, string> = {
  assigned: "Được giao trong kỳ",
  completed: "Hoàn thành trong kỳ",
  inProgress: "Đang làm / review",
  open: "Đang mở",
  overdue: "Quá hạn (hiện tại)",
  upcoming: "Sắp đến hạn (7 ngày tới)",
  scoped: "Task liên quan tới kỳ",
};

// Ngày theo giờ địa phương của người dùng (kỳ thống kê tính theo giờ địa phương)
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};
const fileDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
};

/** Xuất "Thống kê công việc" ra .xlsx đúng với kỳ/phạm vi/dự án đang hiển thị; trả về tên file. */
export async function exportStatsExcel(ctx: StatsExportContext): Promise<string> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "KZTEK Work Manager";
  wb.created = new Date();

  // ===== Sheet 1: Tổng quan =====
  const ws1 = wb.addWorksheet("Tổng quan", { properties: { tabColor: { argb: NAVY } } });
  setColumnWidths(ws1, [32, 52, 14]);
  hideGridlines(ws1);
  await addLogoRow(wb, ws1);

  const periodText = `${localDay(ctx.from)} – ${localDay(ctx.to)}`;
  addReportTitle(ws1, `THỐNG KÊ CÔNG VIỆC ${periodText}`, 3);
  if (ctx.truncated) {
    styleSectionRow(ws1, `Lưu ý: sheet "Chi tiết task" chỉ gồm ${ctx.tasks.length}/${ctx.total} task (giới hạn ${DETAIL_LIMIT.toLocaleString("vi-VN")}).`, 3);
  }
  addPlainLine(ws1, `Xuất lúc: ${new Date().toLocaleString("vi-VN")}`, 3);
  ws1.addRow([]);

  styleSectionRow(ws1, "Bộ lọc áp dụng", 3);
  addKeyValueRows(ws1, [...ctx.filters, ["Kỳ thống kê", periodText] as [string, string]], 3);
  ws1.addRow([]);

  const s = ctx.summary;
  const metricStart = addTableBlock(
    ws1, "Chỉ số", ["Chỉ số", "Cách tính", "Giá trị"],
    [
      ["Được giao trong kỳ", "Task có ngày tạo trong kỳ", s.assigned],
      ["Hoàn thành trong kỳ", "Task chuyển sang Hoàn thành trong kỳ", s.completed],
      ["Đang làm / review", `Trạng thái hiện tại (trên tổng ${s.open} task đang mở)`, s.inProgress],
      ["Quá hạn (hiện tại)", "Chưa xong và đã quá hạn tại thời điểm xuất", s.overdue],
      [
        "Đúng hạn (%)",
        s.completedWithDue > 0 ? `${s.completedOnTime}/${s.completedWithDue} task hoàn thành trong kỳ có hạn` : "Chưa có task hoàn thành có hạn",
        s.onTimeRate === null ? "—" : s.onTimeRate,
      ],
      ["Story points hoàn thành", "Tổng points của task hoàn thành trong kỳ", s.completedPoints],
    ],
    ["text", "text", "number"]
  );
  ws1.getCell(metricStart + 4, 3).numFmt = PCT_FMT; // dòng "Đúng hạn (%)"

  // ===== Sheet 2: Theo thành viên (chỉ khi xem nhóm / toàn bộ nhân sự) =====
  if (ctx.members.length > 0) {
    addListSheet(
      wb, "Thành viên",
      ["Thành viên", "Chức danh", "Được giao", "Hoàn thành", "Points", "Đang làm", "Đang mở", "Quá hạn", "Đúng hạn (%)"],
      ctx.members.map((m) => [m.name, m.title ?? "", m.assigned, m.completed, m.completedPoints, m.inProgress, m.open, m.overdue, m.onTimeRate]),
      ["text", "text", "number", "number", "number", "number", "number", "number", "percent"],
      [[20, 32], [18, 28], [11, 13], [12, 14], [10, 12], [11, 13], [11, 13], [10, 12], [14, 16]],
      8
    );
  }

  // ===== Sheet 3: Chi tiết task =====
  addTaskDetailSheet(wb, ctx.tasks, {
    header: "Thuộc chỉ số",
    width: 44,
    value: (t) => (t.metrics ?? []).map((k) => METRIC_KEY_LABELS[k] ?? k).join("; "),
  }, ctx.tzOffsetMinutes ?? 0);

  const fileName = `thong-ke-cong-viec_${fileDay(ctx.from)}_${fileDay(ctx.to)}.xlsx`;
  await downloadWorkbook(wb, fileName);
  return fileName;
}
