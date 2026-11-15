// Small shared helpers.
export const isText = (v) => typeof v === 'string' && v.trim() !== '';
export const asString = (v) => (typeof v === 'string' ? v.trim() : ''); // ignores objects like ?q[$ne]=x
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));
export const toDay = (d) => new Date(d).toISOString().slice(0, 10);       // 'YYYY-MM-DD'
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * 86400000);
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
export const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

export function getPaging(query, defaultLimit = 10) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}
