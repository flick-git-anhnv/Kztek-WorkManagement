"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { Dialog } from "primereact/dialog";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { IMPORT_LIMITS } from "@/lib/import/mapping";
import { ImportFileError, checkImportFile, parseImportFile, type ParsedImportFile } from "@/lib/import/parse-file";
import type { ImportApiResponse } from "@/lib/import/validate";
import { ImportPreview, previewCounts } from "@/components/import/import-preview";
import { exportImportReport } from "@/components/import/import-report-excel";

// =============================================================================
// Hộp thoại Import Sprint & Task — 3 bước: Chọn file -> Xem trước (dryRun) -> Kết quả
// =============================================================================

type Step = 1 | 2 | 3;
const STEPS = ["Chọn file", "Xem trước", "Kết quả"] as const;
const TEMPLATE_URL = "/templates/kztek-import-task-sprint.xlsx";

/** Server đã trả lời rõ ràng là không ghi gì. Lỗi khác (mất mạng, proxy timeout) thì chưa biết đã ghi hay chưa. */
class ImportRejectedError extends Error {}

async function postImport(
  projectId: string,
  parsed: ParsedImportFile,
  dryRun: boolean
): Promise<ImportApiResponse> {
  const res = await fetch(`/api/projects/${projectId}/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ fileName: parsed.fileName, dryRun, sprints: parsed.sprints, tasks: parsed.tasks }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body?.error || `Lỗi máy chủ (${res.status})`;
    // Chỉ lỗi 4xx mới chắc chắn chưa ghi gì
    throw res.status < 500 ? new ImportRejectedError(message) : new Error(message);
  }
  if (!body) throw new Error("Không đọc được phản hồi của máy chủ");
  return body as ImportApiResponse;
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const pad = (n: number) => String(n).padStart(2, "0");
const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// -----------------------------------------------------------------------------
// Stepper
// -----------------------------------------------------------------------------
function Stepper({ step }: { step: Step }) {
  return (
    <ol aria-label="Các bước import" className="flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-line">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const current = n === step;
        const done = n < step;
        return (
          <li key={label} aria-current={current ? "step" : undefined} className={cn("flex items-center gap-2", i < STEPS.length - 1 && "flex-1")}>
            <span
              className={cn(
                "h-6 w-6 shrink-0 rounded-full text-[11px] font-bold flex items-center justify-center",
                current && "bg-accent text-white ring-4 ring-kz-orange/20",
                done && "bg-kz-lavender text-kz-navy [[data-theme=light]_&]:bg-kz-navy-2 [[data-theme=light]_&]:text-white",
                !current && !done && "border border-line-strong text-muted"
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : n}
            </span>
            <span className={cn("text-xs whitespace-nowrap", current ? "font-bold text-foreground" : "text-muted")}>{label}</span>
            {i < STEPS.length - 1 && (
              <span
                className={cn(
                  "h-0.5 flex-1 rounded-full",
                  done ? "bg-kz-lavender [[data-theme=light]_&]:bg-kz-navy-2" : "bg-line"
                )}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

// -----------------------------------------------------------------------------
// Bước 1: vùng kéo thả
// -----------------------------------------------------------------------------
function Dropzone({
  file,
  parsing,
  error,
  onFile,
  onClear,
}: {
  file: File | null;
  parsing: boolean;
  error: string | null;
  onFile: (f: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      {file ? (
        <div className="rounded-xl border border-line bg-surface-2 p-3 flex items-center gap-3">
          <FileSpreadsheet className="h-6 w-6 text-accent shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-foreground">{file.name}</div>
            <div className="text-[11px] text-muted flex items-center gap-1.5">
              {formatSize(file.size)}
              {parsing && (
                <span className="inline-flex items-center gap-1" aria-live="polite">
                  · <Loader2 className="h-3 w-3 animate-spin" /> Đang đọc file…
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClear}
            title="Bỏ file"
            aria-label="Bỏ file"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-muted hover:bg-surface-3 hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Kéo thả file vào đây hoặc chọn file từ máy"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onFile(f);
          }}
          className={cn(
            "h-56 rounded-2xl border-2 border-dashed bg-surface-2 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition-colors px-4",
            "hover:border-accent hover:bg-accent-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-background",
            dragging ? "border-accent bg-accent-subtle" : "border-line-strong"
          )}
        >
          <Upload className="h-10 w-10 text-accent" />
          {dragging ? (
            <div className="text-sm font-semibold text-foreground">Thả file để tải lên</div>
          ) : (
            <div className="text-sm text-foreground">
              Kéo thả file vào đây hoặc <span className="font-bold text-accent underline underline-offset-2">chọn file từ máy</span>
            </div>
          )}
          <div className="text-[11px] text-muted">
            Hỗ trợ .xlsx, .csv · Tối đa 5MB · {IMPORT_LIMITS.maxTasks} task và {IMPORT_LIMITS.maxSprints} sprint/lần
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-kz-orange/40 bg-accent-subtle p-3 text-xs text-foreground flex items-start gap-2">
          <AlertCircle className="h-4 w-4 text-accent shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1.5">
            <div>{error}</div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="font-bold text-accent hover:underline cursor-pointer"
            >
              Chọn file khác
            </button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-line bg-surface-2 p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
        <div className="text-xs">
          <div className="font-bold text-foreground flex items-center gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5 text-kz-ink" />
            Chưa có file mẫu?
          </div>
          <div className="text-muted">File mẫu có sẵn sheet Sprints, Tasks và hướng dẫn từng cột.</div>
        </div>
        <Button asChild variant="outline" size="sm" className="rounded-xl border-line text-kz-ink text-xs font-semibold gap-1.5 shrink-0">
          <a href={TEMPLATE_URL} download>
            <Download className="h-3.5 w-3.5" />
            Tải file mẫu (.xlsx)
          </a>
        </Button>
      </div>

      <ul className="text-[11px] text-muted space-y-0.5 list-disc pl-5">
        <li>Trạng thái để trống → «Cần làm». Loại để trống → «Công việc».</li>
        <li>Task trùng (cùng tiêu đề + sprint) sẽ không được tạo lại.</li>
        <li>File CSV chỉ chứa Task (cột giống sheet Tasks).</li>
      </ul>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Bước 3: kết quả
// -----------------------------------------------------------------------------
/** Danh sách rút gọn, bấm «Xem tất cả» để hiện hết */
function ExpandableList<T>({
  title,
  items,
  max,
  className,
  render,
}: {
  title?: string;
  items: T[];
  max: number;
  className: string;
  render: (item: T) => React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      {title && (
        <div className="text-muted">
          {title} ({items.length}):
        </div>
      )}
      <div className={className}>{(expanded ? items : items.slice(0, max)).map(render)}</div>
      {items.length > max && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="font-bold text-accent hover:underline cursor-pointer"
        >
          {expanded ? "Thu gọn" : `Xem tất cả (${items.length})`}
        </button>
      )}
    </div>
  );
}

function ImportResultView({
  result,
  preview,
  onOpenTask,
}: {
  result: ImportApiResponse;
  preview: ImportApiResponse | null;
  onOpenTask: (taskId: string) => void;
}) {
  const s = result.summary.sprints;
  const t = result.summary.tasks;
  const nothing = s.created === 0 && t.created === 0;
  const dupExisting = result.summary.duplicates.existing;
  const dupInFile = result.summary.duplicates.inFile;
  const dupSprints = result.summary.duplicates.sprints.filter((d) => d.dupOfRow !== null);
  const reusedSprints = result.summary.duplicates.sprints.filter((d) => d.dupOfRow === null);
  const dupTotal = dupExisting.length + dupInFile.length + dupSprints.length + reusedSprints.length;
  const errorRows = [...result.sprints, ...result.tasks].filter((r) => r.result === "ERROR");
  const changed =
    preview &&
    (preview.summary.tasks.created !== t.created ||
      preview.summary.sprints.created !== s.created ||
      preview.summary.tasks.dupExisting !== t.dupExisting);

  const extras: string[] = [];
  if (result.summary.labelsCreated) extras.push(`Đã tạo ${result.summary.labelsCreated} nhãn mới`);
  if (t.unassigned) extras.push(`${t.unassigned} task chưa có người thực hiện`);
  if (result.summary.assignedUsers) extras.push(`Đã giao việc cho ${result.summary.assignedUsers} người khác`);

  const stat = (n: number, label: string, tone: "main" | "muted" | "error" = "muted") => (
    <div className="flex items-baseline gap-2">
      <span
        className={cn(
          "text-lg font-bold tabular-nums",
          tone === "main" ? "text-foreground" : tone === "error" && n > 0 ? "text-accent" : "text-muted"
        )}
      >
        {n}
      </span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex items-start gap-3">
        <span className="h-10 w-10 shrink-0 rounded-full bg-kz-navy-2/10 text-kz-ink flex items-center justify-center">
          {nothing ? <Info className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
        </span>
        <div className="min-w-0">
          <div className="text-base font-bold text-foreground">
            {nothing ? "Không có dữ liệu mới nào được tạo" : "Import hoàn tất"}
          </div>
          <div className="text-xs text-muted truncate">
            {nothing
              ? "Tất cả các dòng đều trùng hoặc lỗi."
              : `File "${result.fileName}" · ${result.project.key} · ${fmtDateTime(result.importedAt)}`}
          </div>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-line p-4 space-y-1">
          <div className="text-[10px] uppercase tracking-wider font-bold text-kz-ink">Sprint</div>
          {stat(s.created, "tạo mới", "main")}
          {stat(s.reused, "dùng lại")}
          {stat(s.dupFile, "trùng trong file (bỏ qua)")}
          {s.errors > 0 && stat(s.errors, "lỗi (bỏ qua)", "error")}
        </div>
        <div className="rounded-xl border border-line p-4 space-y-1">
          <div className="text-[10px] uppercase tracking-wider font-bold text-kz-ink">Task</div>
          {stat(t.created, "tạo mới", "main")}
          {stat(t.dupFile + t.dupExisting, "trùng (bỏ qua)")}
          {stat(t.errors, "lỗi (bỏ qua)", "error")}
        </div>
      </div>

      {dupTotal > 0 && (
        <div className="rounded-xl border border-line p-3 space-y-2 text-xs">
          <div className="font-bold text-foreground flex items-center gap-1.5">
            <Copy className="h-3.5 w-3.5 text-muted" />
            Trùng lặp ({dupTotal})
          </div>
          <ExpandableList
            title="Task trùng với task đã có"
            items={dupExisting}
            max={12}
            className="flex flex-wrap items-center gap-1.5"
            render={(d) => (
              <button
                key={d.row}
                type="button"
                onClick={() => onOpenTask(d.taskId)}
                title={`Dòng ${d.row}: ${d.title}`}
                className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-bold text-accent hover:border-accent cursor-pointer"
              >
                {d.taskKey}
              </button>
            )}
          />
          <ExpandableList
            title="Task trùng trong file"
            items={dupInFile}
            max={5}
            className="space-y-0.5 text-foreground"
            render={(d) => (
              <div key={d.row} className="break-words">
                Dòng {d.row} (giống dòng {d.dupOfRow}) · {d.title}
              </div>
            )}
          />
          <ExpandableList
            title="Sprint trùng trong file"
            items={dupSprints}
            max={5}
            className="space-y-0.5 text-foreground"
            render={(d) => (
              <div key={d.row} className="break-words">
                Dòng {d.row} (giống dòng {d.dupOfRow}) · {d.name}
              </div>
            )}
          />
          <ExpandableList
            title="Sprint đã có trong dự án, dùng lại"
            items={reusedSprints}
            max={5}
            className="space-y-0.5 text-foreground"
            render={(d) => (
              <div key={d.row} className="break-words">
                Dòng {d.row} · {d.name}
              </div>
            )}
          />
        </div>
      )}

      {errorRows.length > 0 && (
        <div className="rounded-xl border border-kz-orange/40 p-3 space-y-1 text-xs">
          <div className="font-bold text-foreground flex items-center gap-1.5">
            <XCircle className="h-3.5 w-3.5 text-accent" />
            Dòng lỗi ({errorRows.length})
          </div>
          <ExpandableList
            items={errorRows}
            max={5}
            className="space-y-1"
            render={(r) => (
                <div key={`${r.sheet}${r.row}`} className="text-foreground">
                  <span className="font-semibold">
                    {r.sheet === "Sprints" ? "Sprints · " : ""}Dòng {r.row}
                  </span>{" "}
                  · {r.issues.filter((i) => i.level === "error").map((i) => i.message).join("; ")}
                </div>
            )}
          />
        </div>
      )}

      {extras.length > 0 && (
        <div className="text-xs text-muted flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0" />
          {extras.join(" · ")}
        </div>
      )}
      {changed && (
        <div className="text-xs text-kz-warn flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0" />
          Kết quả khác bản xem trước do dữ liệu dự án vừa thay đổi.
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Hộp thoại chính
// -----------------------------------------------------------------------------
export function ImportDialog({
  open,
  project,
  userName,
  canChangeProject,
  onChangeProject,
  onOpenChange,
  onImported,
  onOpenTask,
}: {
  open: boolean;
  project: { id: string; key: string; name: string };
  userName?: string;
  canChangeProject: boolean;
  onChangeProject: () => void;
  onOpenChange: (open: boolean) => void;
  onImported: (result: ImportApiResponse) => void;
  onOpenTask: (taskId: string) => void;
}) {
  const titleId = useId();
  const [step, setStep] = useState<Step>(1);
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedImportFile | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportApiResponse | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportApiResponse | null>(null);
  const [importError, setImportError] = useState<{ message: string; rejected: boolean } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // Chống ghi state của lần đọc file cũ khi người dùng đã đổi file
  const parseToken = useRef(0);

  function resetAll() {
    parseToken.current++;
    setStep(1);
    setFile(null);
    setParsing(false);
    setFileError(null);
    setParsed(null);
    setChecking(false);
    setCheckError(null);
    setPreview(null);
    setImporting(false);
    setResult(null);
    setImportError(null);
    setConfirmClose(false);
  }

  // Đóng xong thì dọn trạng thái để lần mở sau bắt đầu lại
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(resetAll, 200);
    return () => clearTimeout(timer);
  }, [open]);

  function close() {
    setConfirmClose(false);
    onOpenChange(false);
  }

  // Bước 1, 3: đóng ngay; bước 2: hỏi lại; đang import: không cho đóng
  function requestClose() {
    if (importing) return;
    if (step === 2 && preview) {
      setConfirmClose(true);
      return;
    }
    close();
  }

  async function handleFile(f: File) {
    const token = ++parseToken.current;
    setFile(f);
    setParsing(false);
    setChecking(false);
    setParsed(null);
    setFileError(null);
    setCheckError(null);
    try {
      checkImportFile(f);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : String(err));
      return;
    }
    setParsing(true);
    try {
      const data = await parseImportFile(f);
      if (token === parseToken.current) setParsed(data);
    } catch (err) {
      if (token !== parseToken.current) return;
      setFileError(
        err instanceof ImportFileError ? err.message : "Không đọc được file. File có thể bị hỏng hoặc đang đặt mật khẩu."
      );
    } finally {
      if (token === parseToken.current) setParsing(false);
    }
  }

  function clearFile() {
    parseToken.current++;
    setFile(null);
    setParsed(null);
    setFileError(null);
    setCheckError(null);
    setParsing(false);
    setChecking(false);
  }

  async function runCheck() {
    if (!parsed) return;
    const token = parseToken.current;
    setChecking(true);
    setCheckError(null);
    try {
      const data = await postImport(project.id, parsed, true);
      if (token !== parseToken.current) return;
      setPreview(data);
      setStep(2);
    } catch (err) {
      if (token === parseToken.current) setCheckError(err instanceof Error ? err.message : String(err));
    } finally {
      if (token === parseToken.current) setChecking(false);
    }
  }

  async function runImport() {
    if (!parsed) return;
    setImporting(true);
    setImportError(null);
    try {
      const data = await postImport(project.id, parsed, false);
      setResult(data);
      setStep(3);
      onImported(data);
    } catch (err) {
      setImportError({
        message: err instanceof Error ? err.message : String(err),
        rejected: err instanceof ImportRejectedError,
      });
      setStep(3);
    } finally {
      setImporting(false);
    }
  }

  async function downloadReport() {
    if (!result) return;
    setDownloading(true);
    try {
      await exportImportReport(result, { importerName: userName, origin: window.location.origin });
    } catch (err) {
      console.error("Lỗi tạo báo cáo import:", err);
    } finally {
      setDownloading(false);
    }
  }

  const counts = preview ? previewCounts(preview.summary) : null;
  const importCount = counts?.newCount ?? 0;

  return (
    <Dialog
      visible={open}
      onHide={requestClose}
      // PrimeReact chỉ nhận Esc khi closable = true (header ẩn nên không hiện thêm nút X)
      closable={!importing}
      showHeader={false}
      closeOnEscape
      dismissableMask={!importing}
      aria-labelledby={titleId}
      aria-busy={importing}
      className="w-screen h-[100dvh] max-h-[100dvh] rounded-none sm:w-[92vw] sm:h-[90vh] sm:max-h-[90vh] sm:rounded-2xl max-w-5xl border border-line bg-surface p-0 shadow-2xl overflow-hidden flex flex-col"
      // globals.css đặt padding !important cho .p-dialog .p-dialog-content -> cần selector mạnh hơn
      contentClassName="[&.p-dialog-content.p-dialog-content]:!p-0 overflow-hidden flex flex-col h-full bg-surface"
    >
      <div className="relative w-full h-full flex flex-col overflow-hidden bg-surface">
        {/* Header */}
        <div className="shrink-0 border-b border-line bg-surface-2 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-9 w-9 shrink-0 rounded-xl bg-accent-subtle text-accent flex items-center justify-center">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div id={titleId} className="text-sm sm:text-base font-bold text-foreground truncate">
                Import Sprint &amp; Task
              </div>
              <div className="text-[11px] sm:text-xs text-muted truncate flex items-center gap-1.5">
                <span>Vào dự án:</span>
                <span className="rounded px-1 py-px text-[10px] font-mono font-bold bg-surface-3 border border-line-strong text-muted-light">
                  {project.key}
                </span>
                <span className="truncate text-foreground">{project.name}</span>
                {canChangeProject && step === 1 && (
                  <>
                    <span>·</span>
                    <button type="button" onClick={onChangeProject} className="text-xs text-kz-ink underline cursor-pointer">
                      Đổi dự án
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={importing}
            title="Đóng (Esc)"
            aria-label="Đóng"
            className="h-8.5 w-8.5 shrink-0 rounded-lg border border-line bg-surface hover:bg-surface-2 flex items-center justify-center text-muted hover:text-foreground hover:border-line-strong transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <Stepper step={step} />

        {/* Nội dung bước */}
        <div className="relative flex-1 min-h-0">
          <div className="h-full overflow-y-auto px-4 sm:px-6 py-4">
          {step === 1 && (
            <div className="space-y-3">
              <Dropzone file={file} parsing={parsing} error={fileError} onFile={handleFile} onClear={clearFile} />
              {checkError && (
                <div role="alert" className="rounded-xl border border-kz-orange/40 bg-accent-subtle p-3 text-xs text-foreground flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                  <div className="flex-1">Không kiểm tra được dữ liệu: {checkError}</div>
                  <button type="button" onClick={runCheck} className="font-bold text-accent hover:underline cursor-pointer shrink-0">
                    Thử lại
                  </button>
                </div>
              )}
            </div>
          )}

          {step === 2 && preview && <ImportPreview preview={preview} />}

          {step === 3 && result && <ImportResultView result={result} preview={preview} onOpenTask={onOpenTask} />}

          {step === 3 && !result && importError && (
            <div className="flex items-start gap-3" role="alert">
              <span className="h-10 w-10 shrink-0 rounded-full bg-accent-subtle text-accent flex items-center justify-center">
                <XCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-base font-bold text-foreground">
                  {importError.rejected
                    ? "Import thất bại — chưa có dữ liệu nào được ghi"
                    : "Chưa rõ kết quả import"}
                </div>
                <div className="text-xs text-muted break-words">{importError.message}</div>
                {!importError.rejected && (
                  <div className="text-xs text-foreground mt-1">
                    Dữ liệu có thể đã được ghi. Hãy kiểm tra Board trước khi thử lại; task đã có sẽ được bỏ qua.
                  </div>
                )}
              </div>
            </div>
          )}

          </div>
          {/* Đang import: phủ vùng nội dung, khóa thao tác */}
          {importing && (
            <div
              aria-live="polite"
              className="absolute inset-0 bg-surface flex flex-col items-center justify-center gap-2 z-20"
            >
              <Loader2 className="h-8 w-8 animate-spin text-accent" />
              <div className="text-sm font-bold text-foreground">Đang import {importCount} dòng…</div>
              <div className="text-xs text-muted">Vui lòng không đóng cửa sổ này.</div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-line bg-surface-2 px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
          {step === 1 && (
            <>
              <span className="text-xs text-muted">Bước 1/3</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={close} className="rounded-xl text-xs font-semibold">
                  Hủy
                </Button>
                <Button
                  size="sm"
                  onClick={runCheck}
                  disabled={!parsed || parsing || checking}
                  className="rounded-xl text-xs font-bold gap-1.5"
                >
                  {checking ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra…
                    </>
                  ) : (
                    <>
                      Kiểm tra dữ liệu <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              </div>
            </>
          )}

          {step === 2 && preview && counts && (
            <>
              <span className="text-xs text-muted hidden sm:inline">
                Sẽ tạo {preview.summary.sprints.created} sprint mới · {preview.summary.tasks.created} task · bỏ qua{" "}
                {counts.dup + counts.error} dòng
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    clearFile();
                    setPreview(null);
                    setStep(1);
                  }}
                  disabled={importing}
                  className="rounded-xl text-xs font-semibold gap-1.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Chọn file khác
                </Button>
                <span title={importCount === 0 ? "Không có dòng hợp lệ để import" : undefined}>
                  <Button
                    size="sm"
                    onClick={runImport}
                    disabled={importCount === 0 || importing}
                    className="rounded-xl text-xs font-bold"
                  >
                    Import {importCount} dòng hợp lệ
                  </Button>
                </span>
              </div>
            </>
          )}

          {step === 3 && result && (
            <>
              <Button variant="outline" size="sm" onClick={resetAll} className="rounded-xl text-xs font-semibold">
                Import file khác
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={downloadReport}
                  disabled={downloading}
                  className="rounded-xl border-line text-kz-ink text-xs font-semibold gap-1.5"
                >
                  {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{downloading ? "Đang tạo báo cáo…" : "Tải báo cáo (.xlsx)"}</span>
                  <span className="sm:hidden">Báo cáo</span>
                </Button>
                <Button size="sm" onClick={close} className="rounded-xl text-xs font-bold">
                  Đi tới Board
                </Button>
              </div>
            </>
          )}

          {step === 3 && !result && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setImportError(null);
                  setStep(2);
                }}
                className="rounded-xl text-xs font-semibold gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Quay lại xem trước
              </Button>
              <Button size="sm" onClick={runImport} disabled={importing} className="rounded-xl text-xs font-bold">
                Thử lại
              </Button>
            </>
          )}
        </div>

        {/* Xác nhận đóng ở bước Xem trước */}
        {confirmClose && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label="Xác nhận đóng"
              className="w-[94vw] max-w-md rounded-2xl border border-line bg-surface p-4 shadow-2xl space-y-3"
            >
              <div className="text-sm font-bold text-foreground">Đóng hộp thoại?</div>
              <div className="text-xs text-muted">Dữ liệu đã đọc từ file sẽ bị bỏ.</div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" autoFocus onClick={() => setConfirmClose(false)} className="rounded-xl text-xs font-semibold">
                  Ở lại
                </Button>
                <Button size="sm" onClick={close} className="rounded-xl text-xs font-bold">
                  Đóng
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
