// Mô tả task trong DB có 2 dạng: markdown/văn bản thuần (dữ liệu cũ) hoặc HTML do trình soạn thảo lưu.
// Hàm thuần — dùng chung client & server.

/**
 * Văn bản thuần (ô Excel/CSV) -> dạng trình soạn thảo lưu (<p>…</p>, nội dung đã escape).
 * Nhờ vậy xem, mở sửa rồi lưu đều ra đúng chữ đã gõ: "5*3*2", "file_name_v2", "a<b" không bị hiểu là markdown / HTML.
 * Kết quả không bao giờ chứa thẻ từ người dùng.
 */
export function plainTextToDescription(text: string): string {
  if (!text) return "";
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => {
      const safe = line
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/ {2}/g, "&nbsp; ");
      return `<p>${safe || "<br>"}</p>`;
    })
    .join("");
}

// Thẻ do trình soạn thảo lưu: thuộc tính luôn nằm trong ngoặc kép/đơn -> "a<b and c>d" không bị coi là thẻ
const TAG = /<(\/?)(p|strong|b|em|i|u|del|s|strike|span|font|ol|ul|li|h[1-6]|blockquote|pre|code|div|mark|br|hr|a|img|table|tbody|thead|tr|th|td)((?:\s+[\w-]+=(?:"[^"]*"|'[^']*'))*)\s*\/?>/gi;
const VOID_TAG = /^(?:br|hr|img)$/;
const BLOCK_TAG = /^(?:p|div|li|ol|ul|h[1-6]|blockquote|pre|tr|table|hr)$/;
const EDGE = "\u0001"; // ranh giới khối: nhiều ranh giới liền nhau chỉ là 1 lần xuống dòng
const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"' };

/**
 * Mô tả -> văn bản thuần cho nơi không hiển thị HTML (email, Discord, /mobile, tooltip…).
 * Kết quả là TEXT: nơi chèn vào HTML vẫn phải escape.
 */
export function descriptionToPlainText(description: string | null | undefined): string {
  if (!description || !/[<&]/.test(description)) return description ?? "";

  // Thẻ thường phải có cả mở lẫn đóng; "a<b>c" đứng một mình là chữ
  const opened = new Set<string>();
  const closed = new Set<string>();
  for (const m of description.matchAll(TAG)) (m[1] ? closed : opened).add(m[2].toLowerCase());

  return description
    .replace(/>\s*\n\s*</g, "><")
    .replace(TAG, (tag: string, _slash: string, rawName: string) => {
      const name = rawName.toLowerCase();
      if (!VOID_TAG.test(name) && !(opened.has(name) && closed.has(name))) return tag;
      if (name === "br") return "\n";
      return BLOCK_TAG.test(name) ? EDGE : "";
    })
    .replace(/\n?\u0001+/g, "\n") // <br> cuối khối không tạo thêm dòng
    .replace(/&(?:(nbsp|amp|lt|gt|quot)|#(\d{1,6})|#x([0-9a-f]{1,5}));/gi, (_, name?: string, dec?: string, hex?: string) =>
      name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex!, 16))
    )
    .trim();
}
