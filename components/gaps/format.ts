const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en");

/** 335000 → "335K", 1900 → "1.9K". */
export function formatCount(value: number) {
  return compact.format(value);
}

/** 1204 → "1,204". */
export function formatWhole(value: number) {
  return whole.format(value);
}

export function truncate(text: string, length: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length - 1).trimEnd()}…` : clean;
}

/** Up to two initials from a name or handle, e.g. "Chris Pathway" → "CP", "chrispathway" → "C". */
export function initials(name: string) {
  const words = name.replace(/^@/, "").split(/[\s._-]+/).filter(Boolean);
  return (words.slice(0, 2).map((word) => word[0]).join("") || "?").toUpperCase();
}

/** What the creator typed ("@name", "name" or a profile URL) as a bare handle, for display while the server works. */
export function displayHandle(input: string) {
  const value = input.trim();
  const fromUrl = value.match(/instagram\.com\/([^/?#]+)/i);
  return (fromUrl ? fromUrl[1] : value).replace(/^@/, "").replace(/\/+$/, "");
}

/** "Dec 3" or "Dec 3, 2025" when not this year. */
export function shortDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "1.9K likes, 120 comments"; empty when neither is known. */
export function engagement(likes?: number, comments?: number) {
  const parts: string[] = [];
  if (likes !== undefined) parts.push(`${formatCount(likes)} like${likes === 1 ? "" : "s"}`);
  if (comments !== undefined) parts.push(`${formatCount(comments)} comment${comments === 1 ? "" : "s"}`);
  return parts.join(", ");
}
