import { HttpError } from './errors.js';

export function str(v: unknown, name: string, { max = 500, required = true } = {}): string {
  if (v === undefined || v === null || v === '') {
    if (required) throw new HttpError(400, `${name} is required.`);
    return '';
  }
  if (typeof v !== 'string') throw new HttpError(400, `${name} must be a string.`);
  const t = v.trim();
  if (t.length > max) throw new HttpError(400, `${name} is too long.`);
  return t;
}

export function int(v: unknown, name: string, min: number, max: number, def: number): number {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} must be an integer between ${min} and ${max}.`);
  return n;
}

export function num(v: unknown, name: string, min: number, max: number, def: number): number {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${name} must be a number between ${min} and ${max}.`);
  return n;
}

export function oneOf<T extends string>(v: unknown, name: string, allowed: readonly T[], def?: T): T {
  if ((v === undefined || v === '') && def !== undefined) return def;
  if (typeof v !== 'string' || !allowed.includes(v as T)) throw new HttpError(400, `${name} must be one of: ${allowed.join(', ')}.`);
  return v as T;
}

export function bool(v: unknown, def: boolean): boolean {
  if (v === undefined || v === null || v === '') return def;
  return v === true || v === 'true';
}

/** Parses `{"field":["v1","v2"]}` and keeps only whitelisted fields with string values. */
export function filters(v: unknown, allowedFields: string[]): Record<string, string[]> {
  if (v === undefined || v === '') return {};
  let parsed: unknown;
  try {
    parsed = typeof v === 'string' ? JSON.parse(v) : v;
  } catch {
    throw new HttpError(400, 'filters must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new HttpError(400, 'filters must be an object.');
  const out: Record<string, string[]> = {};
  for (const [k, vals] of Object.entries(parsed as Record<string, unknown>)) {
    if (!allowedFields.includes(k)) throw new HttpError(400, `Unsupported filter field: ${k}`);
    if (!Array.isArray(vals) || vals.some((x) => typeof x !== 'string' || x.length > 200)) throw new HttpError(400, `Filter ${k} must be an array of strings.`);
    if (vals.length) out[k] = (vals as string[]).slice(0, 50);
  }
  return out;
}
