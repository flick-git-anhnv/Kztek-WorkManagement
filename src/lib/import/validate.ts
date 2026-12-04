import { plainTextToDescription } from "@/lib/task-description";
import {
  IMPORT_LIMITS,
  PRIORITY_CHOICES,
  SPRINT_COLUMNS,
  SPRINT_STATUS_CHOICES,
  STATUS_CHOICES,
  TASK_COLUMNS,
  TYPE_CHOICES,
  cellText,
  formatIsoDate,
  mapPriority,
  mapSprintStatus,
  mapStatus,
  mapType,
  normalizeName,
  parseDateCell,
  parseStoryPoints,
  priorityLabel,
  splitList,
  sprintStatusLabel,
  statusLabel,
  typeLabel,
  type CellValue,
  type SprintColumnKey,
  type TaskColumnKey,
} from "@/lib/import/mapping";

// =============================================================================
// Kiểm tra dữ liệu import + phát hiện 4 loại trùng. HÀM THUẦN (không DB, không DOM):
// server gọi với dữ liệu dự án vừa đọc trong transaction; client dùng lại type & các helper.
// =============================================================================

export type RawSprintRow = { row: number } & Partial<Record<SprintColumnKey, CellValue>>;
export type RawTaskRow = { row: number } & Partial<Record<TaskColumnKey, CellValue>>;

/** NEW: sẽ tạo · REUSE: dùng lại sprint cũ · DUP: trùng (bỏ qua) · ERROR: lỗi (bỏ qua) */
export type ImportRowResult = "NEW" | "REUSE" | "DUP" | "ERROR";
export type ImportCode = "SPRINT_DUP_FILE" | "SPRINT_EXISTS" | "TASK_DUP_FILE" | "TASK_EXISTS" | "INVALID" | null;

export type ImportIssue = {
  field: string | null; // key cột gây lỗi/cảnh báo (tô màu ô ở bảng xem trước)
  level: "error" | "warn" | "info"; // info: chỉ là ghi chú (trùng, dùng lại) — không tính là cảnh báo
  message: string;
};

export type ValidatedSprintRow = {
  sheet: "Sprints";
  row: number;
  result: ImportRowResult;
  warn: boolean; // có cảnh báo nhưng vẫn nhập / dùng lại
  code: ImportCode;
  issues: ImportIssue[];
  name: string;
  dupOfRow?: number;
  existingSprintId?: string;
  display: {
    name: string;
    goal: string;
    startDate: string;
    endDate: string;
    status: string;
    statusDefault: boolean;
  };
  data?: { name: string; goal: string | null; startDate: string | null; endDate: string | null; status: string };
};

export type TaskSprintRef = { existingId: string } | { newKey: string } | null;

export type ValidatedTaskRow = {
  sheet: "Tasks";
  row: number;
  result: ImportRowResult;
  warn: boolean;
  code: ImportCode;
  issues: ImportIssue[];
  title: string;
  dupOfRow?: number;
  existingTask?: { id: string; key: string };
  taskId?: string; // id task đã tạo (sau khi import thật)
  taskKey?: string; // mã task đã tạo, vd KZ-31
  display: {
    title: string;
    type: string;
    typeDefault: boolean;
    status: string;
    statusDefault: boolean;
    priority: string;
    priorityDefault: boolean;
    storyPoints: string;
    assignee: string;
    sprint: string;
    dueDate: string;
    labels: string;
  };
  data?: {
    title: string;
    description: string | null;
    type: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    assigneeId: string | null;
    sprint: TaskSprintRef;
    dueDate: string | null; // yyyy-mm-dd
    labelKeys: string[]; // tên nhãn đã chuẩn hoá (tra id sau khi tạo nhãn mới)
    subtasks: string[];
    contactName: string | null;
    contactPhone: string | null;
  };
};

export type ImportContext = {
  projectKey: string;
  sprints: {
    id: string;
    name: string;
    goal: string | null;
    status: string;
    startDate: string | Date | null;
    endDate: string | Date | null;
  }[];
  tasks: { id: string; number: number; title: string; sprintId: string | null }[];
  labels: { id: string; name: string }[];
  members: { userId: string; name: string; email: string }[];
  canCreateTask: boolean; // tasks.create — kèm quyền tạo nhãn mới
  canCreateSprint: boolean;
  canManageSprint: boolean; // sprints.manage: được tạo sprint ở trạng thái Đang chạy / Hoàn thành
};

export type ImportSummary = {
  sprints: { total: number; created: number; reused: number; dupFile: number; errors: number; warnings: number };
  tasks: {
    total: number;
    created: number;
    dupFile: number;
    dupExisting: number;
    errors: number;
    warnings: number;
    unassigned: number;
  };
  labelsCreated: number;
  assignedUsers: number;
  duplicates: {
    existing: { row: number; title: string; taskKey: string; taskId: string }[];
    inFile: { row: number; title: string; dupOfRow: number }[];
    sprints: { row: number; name: string; dupOfRow: number | null }[]; // null: đã có trong dự án (dùng lại)
  };
};

export type ImportValidation = {
  sprints: ValidatedSprintRow[];
  tasks: ValidatedTaskRow[];
  newLabels: { key: string; name: string }[]; // nhãn sẽ tạo mới (tên hiển thị = cách viết đầu tiên trong file)
  summary: ImportSummary;
};

const EXCEL_ERROR = /^#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!|GETTING_DATA)$/;

// Độ dài tối đa từng cột. Cột chọn giá trị / ngày cũng bị chặn để không lặp lại dữ liệu rác trong câu báo lỗi
const COLUMN_MAX: Record<string, number> = {
  title: 200, description: 5000, contactName: 120, contactPhone: 50, name: 100, goal: 300,
  type: 100, status: 100, priority: 100, storyPoints: 100, dueDate: 100, startDate: 100, endDate: 100,
  sprint: 100, assignee: 320,
};

/**
 * Ô lỗi công thức (#DIV/0!) hoặc quá dài: báo lỗi đúng cột rồi bỏ giá trị, để chỉ dòng đó bị loại
 * và dữ liệu quá dài không bị xử lý / trả ngược về client (riêng tên thì cắt ngắn để còn nhận ra dòng).
 */
function guardCells<R extends { row: number }>(raw: R, columns: readonly { key: string; header: string }[], issues: ImportIssue[]): R {
  const clean = { ...raw } as Record<string, unknown>;
  for (const { key, header } of columns) {
    const text = cellText(clean[key] as CellValue);
    const max = COLUMN_MAX[key] ?? IMPORT_LIMITS.maxCellLength;
    if (EXCEL_ERROR.test(text)) {
      issues.push({ field: key, level: "error", message: `${header}: ô bị lỗi công thức (${text})` });
      clean[key] = null;
    } else if (text.length > max) {
      issues.push({ field: key, level: "error", message: tooLong(header, text, max) });
      clean[key] = key === "title" || key === "name" ? text.slice(0, max) : null;
    }
  }
  return clean as R;
}

const LABEL_MAX = 50; // giống API tạo nhãn

const tooLong = (column: string, value: string, max: number) =>
  `${column}: dài ${value.length} ký tự, tối đa ${max}`;
const invalidChoice = (column: string, value: string, choices: string) =>
  `${column}: «${value}» không hợp lệ. Chọn một trong: ${choices}`;
const invalidDate = (column: string, value: string) =>
  `${column}: «${value}» không phải ngày hợp lệ (dd/mm/yyyy)`;

// Date/ISO -> yyyy-mm-dd theo UTC (ngày sprint lưu 00:00 UTC)
function isoOf(value: string | Date | null): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function finalize<T extends { result: ImportRowResult; warn: boolean; issues: ImportIssue[]; code: ImportCode }>(row: T): T {
  if (row.result !== "DUP" && row.issues.some((i) => i.level === "error")) {
    row.result = "ERROR";
    row.code = "INVALID";
  }
  row.warn = row.result !== "ERROR" && row.result !== "DUP" && row.issues.some((i) => i.level === "warn");
  return row;
}

// -----------------------------------------------------------------------------
// Sprints
// -----------------------------------------------------------------------------
function validateSprints(raw: RawSprintRow[], ctx: ImportContext): ValidatedSprintRow[] {
  const existingByName = new Map<string, ImportContext["sprints"][number]>();
  for (const s of ctx.sprints) {
    const key = normalizeName(s.name);
    if (!existingByName.has(key)) existingByName.set(key, s);
  }
  const firstValidRowByName = new Map<string, number>();
  let activeName = ctx.sprints.find((s) => s.status === "ACTIVE")?.name ?? null;

  return raw.map((rawRow) => {
    const issues: ImportIssue[] = [];
    const r = guardCells(rawRow, SPRINT_COLUMNS, issues);
    const name = cellText(r.name).replace(/\s+/g, " ");
    const goal = cellText(r.goal);
    const statusRaw = cellText(r.status);
    const start = parseDateCell(r.startDate);
    const end = parseDateCell(r.endDate);

    if (!name && issues.some((i) => i.field === "name")) {
      // đã báo lỗi ô ở guardCells
    } else if (!name) issues.push({ field: "name", level: "error", message: "Tên sprint: bắt buộc" });
    else if (name.length < 2) issues.push({ field: "name", level: "error", message: "Tên sprint: phải có ít nhất 2 ký tự" });
    if (!start.valid) issues.push({ field: "startDate", level: "error", message: invalidDate("Ngày bắt đầu", cellText(r.startDate)) });
    if (!end.valid) issues.push({ field: "endDate", level: "error", message: invalidDate("Ngày kết thúc", cellText(r.endDate)) });
    if (start.iso && end.iso && end.iso < start.iso)
      issues.push({ field: "endDate", level: "error", message: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu" });

    const status = statusRaw ? mapSprintStatus(statusRaw) : "PLANNING";
    if (!status) issues.push({ field: "status", level: "error", message: invalidChoice("Trạng thái", statusRaw, SPRINT_STATUS_CHOICES) });

    const row: ValidatedSprintRow = {
      sheet: "Sprints",
      row: r.row,
      result: "NEW",
      warn: false,
      code: null,
      issues,
      name,
      display: {
        name,
        goal,
        startDate: start.iso ? formatIsoDate(start.iso) : cellText(r.startDate),
        endDate: end.iso ? formatIsoDate(end.iso) : cellText(r.endDate),
        status: status ? sprintStatusLabel(status) : statusRaw,
        statusDefault: !statusRaw,
      },
    };

    if (issues.some((i) => i.level === "error")) return finalize(row);

    const key = normalizeName(name);
    const dupOf = firstValidRowByName.get(key);
    if (dupOf !== undefined) {
      row.result = "DUP";
      row.code = "SPRINT_DUP_FILE";
      row.dupOfRow = dupOf;
      row.issues.push({ field: "name", level: "info", message: `Trùng với dòng ${dupOf}` });
      return finalize(row);
    }

    const existing = existingByName.get(key);
    if (!existing && !ctx.canCreateSprint) {
      row.issues.push({ field: "name", level: "error", message: "Sprint: bạn không có quyền tạo sprint mới" });
      return finalize(row);
    }
    // Chỉ dòng được nhập mới là "dòng gốc" để dòng sau so trùng
    firstValidRowByName.set(key, r.row);

    if (existing) {
      row.result = "REUSE";
      row.code = "SPRINT_EXISTS";
      row.existingSprintId = existing.id;
      const oldStart = isoOf(existing.startDate);
      const oldEnd = isoOf(existing.endDate);
      const dateDiff = (start.iso && start.iso !== oldStart) || (end.iso && end.iso !== oldEnd);
      const goalDiff = goal && normalizeName(goal) !== normalizeName(existing.goal);
      if (dateDiff) {
        const range = oldStart || oldEnd ? `${formatIsoDate(oldStart) || "?"}–${formatIsoDate(oldEnd) || "?"}` : "chưa đặt";
        row.issues.push({
          field: start.iso && start.iso !== oldStart ? "startDate" : "endDate",
          level: "warn",
          message: `Đã có sprint cùng tên với ngày ${range} khác file — dùng sprint cũ`,
        });
      }
      if (goalDiff) row.issues.push({ field: "goal", level: "warn", message: "Đã có sprint cùng tên với mục tiêu khác file — dùng sprint cũ" });
      // Thông điệp "dùng lại" chỉ là thông tin, không tính là cảnh báo
      if (!dateDiff && !goalDiff) row.issues.push({ field: null, level: "info", message: "Đã có trong dự án, dùng lại sprint cũ" });
      return finalize(row);
    }

    // Mỗi dự án chỉ 1 sprint Đang chạy; đặt trạng thái khác "Lên kế hoạch" cần quyền quản lý sprint
    let finalStatus = status!;
    if (finalStatus !== "PLANNING" && !ctx.canManageSprint) {
      row.issues.push({
        field: "status",
        level: "warn",
        message: `Trạng thái: không có quyền kích hoạt/đóng sprint → tạo ở trạng thái «${sprintStatusLabel("PLANNING")}»`,
      });
      finalStatus = "PLANNING";
    } else if (finalStatus === "ACTIVE" && activeName) {
      row.issues.push({
        field: "status",
        level: "warn",
        message: `Trạng thái: dự án đã có sprint đang chạy «${activeName}» → tạo ở trạng thái «${sprintStatusLabel("PLANNING")}»`,
      });
      finalStatus = "PLANNING";
    }
    if (finalStatus === "ACTIVE") activeName = name;
    if (finalStatus !== status) row.display.status = sprintStatusLabel(finalStatus);

    row.data = { name, goal: goal || null, startDate: start.iso, endDate: end.iso, status: finalStatus };
    return finalize(row);
  });
}

// -----------------------------------------------------------------------------
// Tasks
// -----------------------------------------------------------------------------
function validateTasks(
  raw: RawTaskRow[],
  ctx: ImportContext,
  sprintRows: ValidatedSprintRow[],
  newLabels: Map<string, string>
): ValidatedTaskRow[] {
  const existingSprintByName = new Map<string, ImportContext["sprints"][number]>();
  for (const s of ctx.sprints) {
    const key = normalizeName(s.name);
    if (!existingSprintByName.has(key)) existingSprintByName.set(key, s);
  }
  // Sprint trong file: dòng tạo mới hợp lệ + dòng lỗi (để báo đúng lý do)
  const fileSprintByName = new Map<string, ValidatedSprintRow>();
  for (const s of sprintRows) {
    const key = normalizeName(s.name);
    if (!key) continue;
    const prev = fileSprintByName.get(key);
    if (!prev || (prev.result === "ERROR" && s.result === "NEW")) fileSprintByName.set(key, s);
  }

  const existingTaskByKey = new Map<string, ImportContext["tasks"][number]>();
  for (const t of ctx.tasks) {
    const key = `${normalizeName(t.title)}|${t.sprintId ?? ""}`;
    if (!existingTaskByKey.has(key)) existingTaskByKey.set(key, t);
  }

  const labelByName = new Map(ctx.labels.map((l) => [normalizeName(l.name), l]));
  const membersByEmail = new Map(ctx.members.map((m) => [m.email.trim().toLowerCase(), m]));
  const membersByName = new Map<string, ImportContext["members"]>();
  for (const m of ctx.members) {
    const key = normalizeName(m.name);
    const sameName = membersByName.get(key);
    if (sameName) sameName.push(m);
    else membersByName.set(key, [m]);
  }

  const firstRowByKey = new Map<string, number>();

  return raw.map((rawRow) => {
    const issues: ImportIssue[] = [];
    const r = guardCells(rawRow, TASK_COLUMNS, issues);
    const title = cellText(r.title).replace(/\s+/g, " ");
    const description = cellText(r.description);
    const storedDescription = plainTextToDescription(description);
    const typeRaw = cellText(r.type);
    const statusRaw = cellText(r.status);
    const priorityRaw = cellText(r.priority);
    const assigneeRaw = cellText(r.assignee);
    const sprintRaw = cellText(r.sprint).replace(/\s+/g, " ");
    const contactName = cellText(r.contactName);
    const contactPhone = cellText(r.contactPhone);

    if (!title && issues.some((i) => i.field === "title")) {
      // đã báo lỗi ô ở guardCells
    } else if (!title) issues.push({ field: "title", level: "error", message: "Tiêu đề: bắt buộc" });
    // Dạng lưu dài hơn nguyên văn (thẻ dòng, ký tự escape): vượt 5000 thì về sau không sửa được task (giới hạn của API sửa)
    if (storedDescription.length > 5000)
      issues.push({
        field: "description",
        level: "error",
        message: `Mô tả: quá dài khi lưu (${storedDescription.length}/5000 ký tự, tính cả định dạng dòng), hãy rút gọn`,
      });

    const type = typeRaw ? mapType(typeRaw) : "TASK";
    if (!type) issues.push({ field: "type", level: "error", message: invalidChoice("Loại", typeRaw, TYPE_CHOICES) });
    const status = statusRaw ? mapStatus(statusRaw) : "TODO";
    if (!status) issues.push({ field: "status", level: "error", message: invalidChoice("Trạng thái", statusRaw, STATUS_CHOICES) });
    const priority = priorityRaw ? mapPriority(priorityRaw) : "MEDIUM";
    if (!priority)
      issues.push({ field: "priority", level: "error", message: invalidChoice("Ưu tiên", priorityRaw, PRIORITY_CHOICES) });

    const sp = parseStoryPoints(r.storyPoints);
    if (!sp.valid) issues.push({ field: "storyPoints", level: "error", message: "Story points: phải là số nguyên từ 0 đến 100" });

    const due = parseDateCell(r.dueDate);
    if (!due.valid) issues.push({ field: "dueDate", level: "error", message: invalidDate("Hạn chót", cellText(r.dueDate)) });

    const subtasks = splitList(r.subtasks, ";", IMPORT_LIMITS.maxSubtasksPerTask) ?? [];
    const labelInputs = splitList(r.labels, ",", IMPORT_LIMITS.maxLabelsPerTask) ?? [];
    const tooMany = (field: string, column: string, max: number) =>
      issues.push({ field, level: "error", message: `${column}: quá nhiều mục, tối đa ${max} mỗi task` });
    if (!subtasks.length && /[^;\s]/.test(cellText(r.subtasks))) tooMany("subtasks", "Subtasks", IMPORT_LIMITS.maxSubtasksPerTask);
    if (!labelInputs.length && /[^,\s]/.test(cellText(r.labels))) tooMany("labels", "Nhãn", IMPORT_LIMITS.maxLabelsPerTask);
    const longSub = subtasks.find((s) => s.length > 200);
    if (longSub)
      issues.push({ field: "subtasks", level: "error", message: `Subtasks: «${longSub.slice(0, 40)}…» dài ${longSub.length} ký tự, tối đa 200` });

    // Người thực hiện: email trước, rồi họ tên — chỉ trong thành viên dự án
    let assigneeId: string | null = null;
    let assigneeName = "";
    if (assigneeRaw) {
      const byEmail = membersByEmail.get(assigneeRaw.toLowerCase());
      const byName = byEmail ? [] : membersByName.get(normalizeName(assigneeRaw)) ?? [];
      if (byEmail) {
        assigneeId = byEmail.userId;
        assigneeName = byEmail.name;
      } else if (byName.length === 1) {
        assigneeId = byName[0].userId;
        assigneeName = byName[0].name;
      } else if (byName.length > 1) {
        issues.push({
          field: "assignee",
          level: "warn",
          message: `Người thực hiện: có ${byName.length} người tên «${assigneeRaw}» → để trống, hãy dùng email`,
        });
      } else {
        issues.push({
          field: "assignee",
          level: "warn",
          message: `Người thực hiện: không tìm thấy «${assigneeRaw}» trong thành viên dự án → để trống`,
        });
      }
    }

    // Sprint: ưu tiên sprint đã có trong dự án, sau đó sprint tạo mới trong file
    let sprint: TaskSprintRef = null;
    let sprintKey = "";
    if (sprintRaw) {
      const key = normalizeName(sprintRaw);
      const existing = existingSprintByName.get(key);
      const inFile = fileSprintByName.get(key);
      if (existing) {
        sprint = { existingId: existing.id };
        sprintKey = existing.id;
      } else if (inFile && inFile.result === "NEW") {
        sprint = { newKey: key };
        sprintKey = `new:${key}`;
      } else if (inFile) {
        issues.push({
          field: "sprint",
          level: "error",
          message: `Sprint: «${sprintRaw}» ở dòng ${inFile.row} sheet Sprints bị lỗi, không tạo được`,
        });
      } else {
        issues.push({ field: "sprint", level: "error", message: `Sprint: «${sprintRaw}» không có trong file và dự án` });
      }
    }

    // Nhãn: có sẵn -> gắn; chưa có -> tạo mới. Map: tên chuẩn hoá -> tên hiển thị
    const labels = new Map<string, string>();
    for (const name of labelInputs) {
      const key = normalizeName(name);
      if (labels.has(key)) continue;
      if (name.length > LABEL_MAX) {
        issues.push({ field: "labels", level: "warn", message: `Nhãn: «${name.slice(0, 30)}…» dài quá ${LABEL_MAX} ký tự → bỏ qua nhãn này` });
        continue;
      }
      const existing = labelByName.get(key);
      if (existing) {
        labels.set(key, existing.name);
      } else {
        labels.set(key, newLabels.get(key) ?? name);
        issues.push({ field: "labels", level: "warn", message: `Nhãn: sẽ tạo mới «${name}»` });
      }
    }

    const row: ValidatedTaskRow = {
      sheet: "Tasks",
      row: r.row,
      result: "NEW",
      warn: false,
      code: null,
      issues,
      title,
      display: {
        title,
        type: type ? typeLabel(type) : typeRaw,
        typeDefault: !typeRaw,
        status: status ? statusLabel(status) : statusRaw,
        statusDefault: !statusRaw,
        priority: priority ? priorityLabel(priority) : priorityRaw,
        priorityDefault: !priorityRaw,
        storyPoints: sp.value !== null ? String(sp.value) : cellText(r.storyPoints),
        assignee: assigneeName || assigneeRaw,
        sprint: sprintRaw,
        dueDate: due.iso ? formatIsoDate(due.iso) : cellText(r.dueDate),
        labels: Array.from(labels.values()).join(", ") || cellText(r.labels).slice(0, 100),
      },
    };

    if (issues.some((i) => i.level === "error")) return finalize(row);

    // Trùng: tiêu đề + sprint (đã chuẩn hoá)
    const dupKey = `${normalizeName(title)}|${sprintKey}`;
    const existingTask = existingTaskByKey.get(dupKey);
    if (existingTask) {
      const taskKey = `${ctx.projectKey}-${existingTask.number}`;
      row.result = "DUP";
      row.code = "TASK_EXISTS";
      row.existingTask = { id: existingTask.id, key: taskKey };
      row.issues = [{ field: "title", level: "info", message: `Trùng với task đã có ${taskKey}` }];
      return finalize(row);
    }
    const dupOf = firstRowByKey.get(dupKey);
    if (dupOf !== undefined) {
      row.result = "DUP";
      row.code = "TASK_DUP_FILE";
      row.dupOfRow = dupOf;
      row.issues = [{ field: "title", level: "info", message: `Trùng với dòng ${dupOf}` }];
      return finalize(row);
    }
    if (!ctx.canCreateTask) {
      row.issues = [{ field: "title", level: "error", message: "Task: bạn không có quyền tạo task" }];
      return finalize(row);
    }
    firstRowByKey.set(dupKey, r.row);

    // Chỉ dòng sẽ tạo mới mới đăng ký nhãn cần tạo
    for (const [key, name] of labels) {
      if (!labelByName.has(key) && !newLabels.has(key)) newLabels.set(key, name);
    }

    row.data = {
      title,
      description: storedDescription || null,
      type: type!,
      status: status!,
      priority: priority!,
      storyPoints: sp.value,
      assigneeId,
      sprint,
      dueDate: due.iso,
      labelKeys: Array.from(labels.keys()),
      subtasks,
      contactName: contactName || null,
      contactPhone: contactPhone || null,
    };
    return finalize(row);
  });
}

/** Tổng hợp số liệu từ các dòng đã kiểm tra (dùng chung dryRun, kết quả thật, thông báo, báo cáo) */
export function buildImportSummary(
  sprints: ValidatedSprintRow[],
  tasks: ValidatedTaskRow[],
  labelsCreated: number,
  assignedUsers = 0
): ImportSummary {
  const count = <T>(list: T[], pred: (x: T) => boolean) => list.filter(pred).length;
  return {
    sprints: {
      total: sprints.length,
      created: count(sprints, (s) => s.result === "NEW"),
      reused: count(sprints, (s) => s.result === "REUSE"),
      dupFile: count(sprints, (s) => s.code === "SPRINT_DUP_FILE"),
      errors: count(sprints, (s) => s.result === "ERROR"),
      warnings: count(sprints, (s) => s.warn),
    },
    tasks: {
      total: tasks.length,
      created: count(tasks, (t) => t.result === "NEW"),
      dupFile: count(tasks, (t) => t.code === "TASK_DUP_FILE"),
      dupExisting: count(tasks, (t) => t.code === "TASK_EXISTS"),
      errors: count(tasks, (t) => t.result === "ERROR"),
      warnings: count(tasks, (t) => t.warn),
      unassigned: count(tasks, (t) => t.result === "NEW" && !t.data?.assigneeId),
    },
    labelsCreated,
    assignedUsers,
    duplicates: {
      existing: tasks
        .filter((t) => t.code === "TASK_EXISTS" && t.existingTask)
        .map((t) => ({ row: t.row, title: t.title, taskKey: t.existingTask!.key, taskId: t.existingTask!.id })),
      inFile: tasks
        .filter((t) => t.code === "TASK_DUP_FILE")
        .map((t) => ({ row: t.row, title: t.title, dupOfRow: t.dupOfRow ?? 0 })),
      sprints: sprints
        .filter((s) => s.code === "SPRINT_DUP_FILE" || s.code === "SPRINT_EXISTS")
        .map((s) => ({ row: s.row, name: s.name, dupOfRow: s.dupOfRow ?? null })),
    },
  };
}

/** Kiểm tra toàn bộ file. Không tin dữ liệu client: server luôn gọi lại hàm này trước khi ghi. */
export function validateImport(input: { sprints: RawSprintRow[]; tasks: RawTaskRow[] }, ctx: ImportContext): ImportValidation {
  const sprints = validateSprints(input.sprints, ctx);
  const newLabels = new Map<string, string>();
  const tasks = validateTasks(input.tasks, ctx, sprints, newLabels);
  // Sprint mới không có task nào dùng tới vẫn được tạo (người dùng có thể chỉ import sprint)
  const labels = Array.from(newLabels, ([key, name]) => ({ key, name }));
  return { sprints, tasks, newLabels: labels, summary: buildImportSummary(sprints, tasks, labels.length) };
}

/** Response của POST /api/projects/[projectId]/import (dryRun và ghi thật dùng chung) */
export type ImportApiResponse = {
  dryRun: boolean;
  fileName: string;
  project: { id: string; key: string; name: string };
  importedAt: string;
  summary: ImportSummary;
  newLabels: string[];
  sprints: Omit<ValidatedSprintRow, "data">[];
  tasks: Omit<ValidatedTaskRow, "data">[];
};

/** Kiểm tra giới hạn số dòng; trả về thông điệp lỗi hoặc null */
export function checkImportLimits(taskCount: number, sprintCount: number): string | null {
  if (taskCount > IMPORT_LIMITS.maxTasks || sprintCount > IMPORT_LIMITS.maxSprints) {
    const parts: string[] = [];
    if (taskCount > IMPORT_LIMITS.maxTasks) parts.push(`${taskCount} task (tối đa ${IMPORT_LIMITS.maxTasks})`);
    if (sprintCount > IMPORT_LIMITS.maxSprints) parts.push(`${sprintCount} sprint (tối đa ${IMPORT_LIMITS.maxSprints})`);
    return `File có ${parts.join(" / ")}. Hãy tách thành nhiều file.`;
  }
  return null;
}

/** Danh sách mã cắt gọn: "KZ-12, KZ-15, … và 8 task khác" */
function shortList(items: string[], max: number, unit: string): string {
  if (items.length <= max) return items.join(", ");
  return `${items.slice(0, max).join(", ")}, … và ${items.length - max} ${unit} khác`;
}

/** Nội dung thông báo kết quả (chuông của người import): bản rút gọn, luôn ghi còn bao nhiêu mục chưa liệt kê */
export function formatImportResultMessage(summary: ImportSummary): string {
  const s = summary.sprints;
  const t = summary.tasks;
  const lines: string[] = [];
  const sprintParts = [`${s.created} tạo mới`, `${s.reused} dùng lại`];
  if (s.dupFile) sprintParts.push(`${s.dupFile} trùng trong file (bỏ qua)`);
  if (s.errors) sprintParts.push(`${s.errors} lỗi (bỏ qua)`);
  lines.push(`SPRINT: ${sprintParts.join(" · ")}`);
  const sprintDups = summary.duplicates.sprints.filter((d) => d.dupOfRow !== null);
  if (sprintDups.length)
    lines.push(`  └ Trùng trong file (${sprintDups.length}): ${shortList(sprintDups.map((d) => `«${d.name}» dòng ${d.row}`), 5, "sprint")}`);

  const taskParts = [`${t.created} tạo mới`];
  if (t.dupFile + t.dupExisting) taskParts.push(`${t.dupFile + t.dupExisting} trùng (bỏ qua)`);
  if (t.errors) taskParts.push(`${t.errors} lỗi (bỏ qua)`);
  lines.push(`TASK: ${taskParts.join(" · ")}`);

  const branches: string[] = [];
  if (t.dupExisting)
    branches.push(
      `Trùng với task đã có (${t.dupExisting}): ${shortList(summary.duplicates.existing.map((d) => d.taskKey), 10, "task")}`
    );
  if (t.dupFile)
    branches.push(`Trùng trong file (${t.dupFile}): ${shortList(summary.duplicates.inFile.map((d) => `dòng ${d.row}`), 10, "dòng")}`);
  branches.forEach((b, i) => {
    lines.push((i === branches.length - 1 ? "  └ " : "  ├ ") + b);
  });

  const extras: string[] = [];
  if (summary.labelsCreated) extras.push(`Đã tạo ${summary.labelsCreated} nhãn mới`);
  if (t.unassigned) extras.push(`${t.unassigned} task chưa có người thực hiện`);
  if (summary.assignedUsers) extras.push(`Đã giao việc cho ${summary.assignedUsers} người khác`);
  if (extras.length) lines.push(extras.join(" · "));
  return lines.join("\n");
}
