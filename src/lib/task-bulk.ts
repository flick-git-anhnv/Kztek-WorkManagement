// Sửa / xóa hàng loạt task (Danh sách của Board) — hằng số & kiểu dùng chung client + server.

export const BULK_MAX_TASKS = 200;

export type BulkField =
  | "status"
  | "priority"
  | "type"
  | "assigneeId"
  | "sprintId"
  | "dueDate"
  | "storyPoints"
  | "labels";

// Quyền cần có ở dự án của task để sửa từng trường
export const BULK_FIELD_PERMISSION: Record<BulkField, string> = {
  status: "tasks.move_status",
  priority: "tasks.edit",
  type: "tasks.edit",
  assigneeId: "tasks.assign",
  sprintId: "tasks.edit",
  dueDate: "tasks.edit",
  storyPoints: "tasks.edit",
  labels: "tasks.edit",
};
export const BULK_DELETE_PERMISSION = "tasks.delete";

export type BulkChanges = {
  status?: string;
  priority?: string;
  type?: string;
  assigneeId?: string | null;
  sprintId?: string | null;
  dueDate?: string | null; // yyyy-mm-dd
  storyPoints?: number | null;
  addLabelIds?: string[];
  removeLabelIds?: string[];
};

export type BulkSkipReason = "NOT_FOUND" | "NO_PERMISSION" | "NOT_MEMBER" | "WRONG_PROJECT" | "CHANGED" | "HAS_TICKET";

export const BULK_SKIP_LABEL: Record<BulkSkipReason, string> = {
  NOT_FOUND: "task đã bị xóa",
  NO_PERMISSION: "không có quyền",
  NOT_MEMBER: "người thực hiện không thuộc dự án",
  WRONG_PROJECT: "sprint hoặc nhãn không thuộc dự án",
  CHANGED: "đã có người thay đổi sau đó",
  HAS_TICKET: "liên kết Ticket KH",
};

// key = null khi người dùng không được biết mã task (task đã xóa hoặc thuộc dự án không tham gia)
export type BulkSkipped = { taskId: string; key: string | null; reason: BulkSkipReason };

export type BulkUpdateResponse = {
  updated: string[];
  unchanged: string[];
  skipped: BulkSkipped[];
  undoId: string | null; // gửi lại { undoId } để hoàn tác
};

export type BulkDeleteResponse = { deleted: string[]; skipped: BulkSkipped[] };
