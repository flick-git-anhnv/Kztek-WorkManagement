// Sinh file mẫu import Task & Sprint (KZTEK)
// Chạy: node scripts/generate-import-template.js  → public/templates/kztek-import-task-sprint.xlsx
const path = require("path");
const root = process.argv[2] || path.join(__dirname, "..");
const out = process.argv[3] || path.join(root, "public", "templates", "kztek-import-task-sprint.xlsx");
const ExcelJS = require("exceljs");

const NAVY = "FF251C53", ORANGE = "FFF05922", NAVY2 = "FF4A3F8C", NAVY_LIGHT = "FFB8B3D6",
  ROW_ALT = "FFF4F2FA", BORDER = "FFCBCBCB", WHITE = "FFFFFFFF";
const FONT = "Calibri";
const thin = { style: "thin", color: { argb: BORDER } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

const LISTS = {
  sprintStatus: ["Lên kế hoạch", "Đang chạy", "Hoàn thành"],
  type: ["Công việc", "Tính năng", "Lỗi phát sinh", "Hạng mục lớn (Epic)"],
  status: ["Tồn đọng (Backlog)", "Cần làm", "Đang thực hiện", "Đang xét duyệt", "Hoàn thành"],
  priority: ["Thấp", "Trung bình", "Cao", "Khẩn cấp"],
};

const wb = new ExcelJS.Workbook();
wb.creator = "KZTEK";
wb.created = new Date();

// ---------- Sheet Hướng dẫn ----------
const guide = wb.addWorksheet("Hướng dẫn", { properties: { tabColor: { argb: ORANGE } }, views: [{ showGridLines: false }] });
guide.columns = [{ width: 3 }, { width: 24 }, { width: 16 }, { width: 70 }];
const logoId = wb.addImage({ filename: path.join(root, "Kztek_Logo.png"), extension: "png" });
guide.addImage(logoId, { tl: { col: 1, row: 0.3 }, ext: { width: 190, height: 56 } });
guide.getRow(1).height = 24; guide.getRow(2).height = 24;

let r = 4;
const title = guide.getCell(`B${r}`);
title.value = "MẪU IMPORT SPRINT & CÔNG VIỆC";
title.font = { name: FONT, size: 18, bold: true, color: { argb: NAVY } };
r++;
guide.getCell(`B${r}`).value = "Điền dữ liệu vào sheet «Sprints» và «Tasks», sau đó tải file lên tại nút Import trên Board của dự án.";
guide.getCell(`B${r}`).font = { name: FONT, size: 11, italic: true, color: { argb: NAVY2 } };
r += 2;

const section = (text) => {
  guide.mergeCells(`B${r}:D${r}`);
  const c = guide.getCell(`B${r}`);
  c.value = text;
  c.font = { name: FONT, size: 12, bold: true, color: { argb: WHITE } };
  c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ORANGE } };
  c.alignment = { vertical: "middle", indent: 1 };
  guide.getRow(r).height = 22;
  r++;
};
const tableHead = () => {
  ["Cột", "Bắt buộc", "Giải thích / giá trị hợp lệ"].forEach((h, i) => {
    const c = guide.getCell(r, 2 + i);
    c.value = h;
    c.font = { name: FONT, bold: true, color: { argb: WHITE } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.border = border;
    c.alignment = { vertical: "middle", horizontal: i === 1 ? "center" : "left", indent: i === 1 ? 0 : 1 };
  });
  guide.getRow(r).height = 22;
  r++;
};
const rowsOf = (rows) => {
  rows.forEach(([col, req, desc], idx) => {
    const vals = [col, req ? "Có" : "", desc];
    vals.forEach((v, i) => {
      const c = guide.getCell(r, 2 + i);
      c.value = v;
      c.font = { name: FONT, size: 11, bold: i === 0, color: { argb: i === 1 && req ? ORANGE : "FF000000" } };
      c.border = border;
      c.alignment = { vertical: "top", wrapText: true, horizontal: i === 1 ? "center" : "left", indent: i === 1 ? 0 : 1 };
      if (idx % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ROW_ALT } };
    });
    const lines = Math.max(1, Math.ceil(String(desc).length / 85));
    guide.getRow(r).height = Math.max(20, lines * 15 + 4);
    r++;
  });
  r++;
};

section("1. Sheet «Sprints» (không bắt buộc — bỏ trống nếu chỉ import task)");
tableHead();
rowsOf([
  ["Tên sprint", true, "2–100 ký tự. Nếu trùng tên sprint đã có trong dự án, hệ thống dùng lại sprint đó (không tạo mới)."],
  ["Mục tiêu", false, "Tối đa 300 ký tự."],
  ["Ngày bắt đầu", false, "Định dạng dd/mm/yyyy (hoặc ô kiểu Ngày của Excel)."],
  ["Ngày kết thúc", false, "dd/mm/yyyy, phải ≥ Ngày bắt đầu."],
  ["Trạng thái", false, "Lên kế hoạch | Đang chạy | Hoàn thành. Mặc định: Lên kế hoạch."],
]);

section("2. Sheet «Tasks»");
tableHead();
rowsOf([
  ["Tiêu đề", true, "1–200 ký tự."],
  ["Mô tả", false, "Tối đa 5000 ký tự. Xuống dòng trong ô bằng Alt+Enter."],
  ["Loại", false, "Công việc | Tính năng | Lỗi phát sinh | Hạng mục lớn (Epic) — đúng tên trên Board. Bỏ trống → mặc định «Công việc»."],
  ["Trạng thái", false, "Tồn đọng (Backlog) | Cần làm | Đang thực hiện | Đang xét duyệt | Hoàn thành. Bỏ trống → mặc định «Cần làm»."],
  ["Ưu tiên", false, "Thấp | Trung bình | Cao | Khẩn cấp. Mặc định: Trung bình."],
  ["Story points", false, "Số nguyên 0–100."],
  ["Người thực hiện", false, "Email (khuyến nghị) hoặc họ tên của thành viên dự án. Không tìm thấy → để trống và cảnh báo."],
  ["Sprint", false, "Tên sprint ở sheet «Sprints» hoặc sprint đã có trong dự án. Bỏ trống → task vào Backlog chung."],
  ["Hạn chót", false, "dd/mm/yyyy."],
  ["Nhãn", false, "Nhiều nhãn cách nhau bằng dấu phẩy. VD: frontend, khẩn. Nhãn chưa có sẽ được tạo mới."],
  ["Subtasks", false, "Nhiều đầu việc con cách nhau bằng dấu chấm phẩy (;)."],
  ["Người liên hệ", false, "Tối đa 120 ký tự."],
  ["SĐT liên hệ", false, "Tối đa 50 ký tự. Nên định dạng ô là Text để giữ số 0 đầu."],
]);

section("3. Lưu ý");
[
  "• Không đổi tên sheet, không đổi/xoá dòng tiêu đề (dòng 1) của sheet «Sprints» và «Tasks».",
  "• Cột tiêu đề màu CAM là bắt buộc; dòng trống hoàn toàn sẽ được bỏ qua.",
  "• Xoá các dòng dữ liệu ví dụ trước khi import thật.",
  "• Tối đa 500 task cho mỗi lần import. Hỗ trợ file .xlsx và .csv (CSV chỉ chứa dữ liệu sheet Tasks).",
  "• Trước khi ghi, hệ thống hiển thị bảng xem trước và báo lỗi/cảnh báo theo từng dòng.",
].forEach((t) => {
  guide.mergeCells(`B${r}:D${r}`);
  const c = guide.getCell(`B${r}`);
  c.value = t;
  c.font = { name: FONT, size: 11 };
  c.alignment = { wrapText: true, vertical: "top" };
  guide.getRow(r).height = 18;
  r++;
});
r++;
guide.getCell(`B${r}`).value = "KZTEK — Công ty CP Đầu tư và Phát triển KZTEK | kztek.net | 0243 99 88 033";
guide.getCell(`B${r}`).font = { name: FONT, size: 9, italic: true, color: { argb: NAVY2 } };

// ---------- Sheet Danh mục (ẩn) cho dropdown ----------
const lists = wb.addWorksheet("Danh mục", { state: "veryHidden" });
const listRef = {};
Object.entries(LISTS).forEach(([key, vals], i) => {
  const col = String.fromCharCode(65 + i);
  vals.forEach((v, j) => (lists.getCell(`${col}${j + 1}`).value = v));
  listRef[key] = `'Danh mục'!$${col}$1:$${col}$${vals.length}`;
});

// ---------- Helper dựng sheet dữ liệu ----------
const MAX_ROWS = 501;
function buildSheet(name, cols, samples) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  const head = ws.getRow(1);
  head.height = 30;
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.required ? `${c.header} *` : c.header;
    cell.font = { name: FONT, bold: true, color: { argb: WHITE } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.required ? ORANGE : NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = border;
    if (c.note) cell.note = c.note;
  });
  samples.forEach((s, idx) => {
    const row = ws.addRow(s);
    row.height = 20;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: FONT, size: 11, color: { argb: "FF555555" }, italic: true };
      cell.border = border;
      cell.alignment = { vertical: "middle", wrapText: false };
      if (idx % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ROW_ALT } };
    });
  });
  // Định dạng + dropdown cho toàn bộ vùng nhập
  cols.forEach((c, i) => {
    const colLetter = ws.getColumn(i + 1).letter;
    for (let rr = 2; rr <= MAX_ROWS; rr++) {
      const cell = ws.getCell(`${colLetter}${rr}`);
      if (c.date) cell.numFmt = "dd/mm/yyyy";
      if (c.text) cell.numFmt = "@";
      if (c.list) cell.dataValidation = { type: "list", allowBlank: true, formulae: [c.list], showErrorMessage: true, errorStyle: "warning", errorTitle: "Giá trị không hợp lệ", error: "Vui lòng chọn từ danh sách." };
      if (c.int) cell.dataValidation = { type: "whole", operator: "between", allowBlank: true, formulae: [0, 100], showErrorMessage: true, errorTitle: "Story points", error: "Nhập số nguyên 0–100." };
      if (c.date) cell.dataValidation = { type: "date", operator: "greaterThan", allowBlank: true, formulae: [new Date(2000, 0, 1)], showErrorMessage: true, errorStyle: "warning", errorTitle: "Ngày không hợp lệ", error: "Nhập ngày dạng dd/mm/yyyy." };
    }
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

const d = (s) => { const [dd, mm, yy] = s.split("/").map(Number); return new Date(Date.UTC(yy, mm - 1, dd)); };

buildSheet("Sprints", [
  { header: "Tên sprint", key: "name", width: 26, required: true, note: "Trùng tên sprint đã có → dùng lại sprint đó." },
  { header: "Mục tiêu", key: "goal", width: 45 },
  { header: "Ngày bắt đầu", key: "start", width: 15, date: true },
  { header: "Ngày kết thúc", key: "end", width: 15, date: true },
  { header: "Trạng thái", key: "status", width: 16, list: listRef.sprintStatus },
], [
  ["Sprint 1 - Tháng 12", "Hoàn thiện module đăng nhập & phân quyền", d("01/12/2026"), d("14/12/2026"), "Đang chạy"],
  ["Sprint 2 - Tháng 12", "Báo cáo & xuất Excel", d("15/12/2026"), d("28/12/2026"), "Lên kế hoạch"],
]);

buildSheet("Tasks", [
  { header: "Tiêu đề", key: "title", width: 38, required: true },
  { header: "Mô tả", key: "desc", width: 40 },
  { header: "Loại", key: "type", width: 20, list: listRef.type, note: "Bỏ trống → mặc định «Công việc»." },
  { header: "Trạng thái", key: "status", width: 18, list: listRef.status, note: "Bỏ trống → mặc định «Cần làm»." },
  { header: "Ưu tiên", key: "priority", width: 13, list: listRef.priority },
  { header: "Story points", key: "sp", width: 10, int: true },
  { header: "Người thực hiện", key: "assignee", width: 26, note: "Email (khuyến nghị) hoặc họ tên thành viên dự án." },
  { header: "Sprint", key: "sprint", width: 22, list: "Sprints!$A$2:$A$200", note: "Chọn sprint ở sheet Sprints hoặc gõ tên sprint đã có trong dự án." },
  { header: "Hạn chót", key: "due", width: 13, date: true },
  { header: "Nhãn", key: "labels", width: 20, note: "Cách nhau bằng dấu phẩy." },
  { header: "Subtasks", key: "subtasks", width: 34, note: "Cách nhau bằng dấu chấm phẩy (;)." },
  { header: "Người liên hệ", key: "contact", width: 18 },
  { header: "SĐT liên hệ", key: "phone", width: 14, text: true },
], [
  ["Thiết kế màn hình đăng nhập", "Theo nhận diện KZTEK, hỗ trợ dark mode", "Tính năng", "Đang thực hiện", "Cao", 5, "nguyenvana@kztek.net", "Sprint 1 - Tháng 12", d("05/12/2026"), "frontend, ui", "Wireframe; Code UI; Review", "", ""],
  ["API xác thực JWT", "", "Công việc", "", "Cao", 3, "tranthib@kztek.net", "Sprint 1 - Tháng 12", d("08/12/2026"), "backend", "", "", ""],
  ["Lỗi không lưu được mật khẩu mới", "Khách phản ánh qua hotline", "Lỗi phát sinh", "Cần làm", "Khẩn cấp", 2, "Trần Thị B", "Sprint 1 - Tháng 12", d("03/12/2026"), "backend, khẩn", "", "Anh Minh", "0912345678"],
  ["Xuất báo cáo tiến độ ra Excel", "", "Tính năng", "Tồn đọng (Backlog)", "Trung bình", 8, "", "Sprint 2 - Tháng 12", d("22/12/2026"), "report", "Thiết kế mẫu; Code export", "", ""],
  ["Nghiên cứu tích hợp SSO", "", "Hạng mục lớn (Epic)", "Tồn đọng (Backlog)", "Thấp", "", "", "", "", "research", "", "", ""],
]);

// Mở file ở sheet Hướng dẫn
wb.views = [{ activeTab: 0 }];
wb.xlsx.writeFile(out).then(() => console.log("OK", out));

