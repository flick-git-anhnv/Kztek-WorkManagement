/** Chuẩn hóa SĐT Việt Nam về dạng 84xxxxxxxxx (INTEGRATION.md §7.2). Trả null nếu sai định dạng. */
export function normalizeVnPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let d = input.replace(/[\s.\-()]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith("0")) d = "84" + d.slice(1);
  return /^84[1-9]\d{8,9}$/.test(d) ? d : null;
}
