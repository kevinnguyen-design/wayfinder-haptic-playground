import { isChannelId } from './channels';
import { PATTERNS } from './data/patterns';
import {
  CUE_IDS,
  type CueId,
  type HapticEvent,
  type Pattern,
  type Shape,
  type Vocabulary,
} from './types';
import { LIMITS, validatePattern, validateVocabulary } from './validate';

export interface Compressor {
  compress(data: Uint8Array): Promise<Uint8Array>;
  decompress(data: Uint8Array): Promise<Uint8Array>;
}

export type ParseResult = { ok: true; value: Vocabulary } | { ok: false; error: string };

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const B64URL_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64URL_REV = new Int16Array(128).fill(-1);
for (let i = 0; i < B64URL_ALPHA.length; i++) {
  B64URL_REV[B64URL_ALPHA.charCodeAt(i)] = i;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SHAPES = new Set<Shape>(['flat', 'rampUp', 'rampDown']);

const TOO_LARGE_HASH_LEN = 6144;
const MAX_HASH_PAYLOAD_LEN = 16_384;
const MAX_JSON_BYTES = 200_000;

export function utf8Encode(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i) as number;
    if (cp > 0xffff) i++;
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] as number;
    if (b0 < 0x80) {
      out += String.fromCodePoint(b0);
      continue;
    }
    let cp: number;
    let extra: number;
    let min: number;
    if ((b0 & 0xe0) === 0xc0) {
      cp = b0 & 0x1f;
      extra = 1;
      min = 0x80;
    } else if ((b0 & 0xf0) === 0xe0) {
      cp = b0 & 0x0f;
      extra = 2;
      min = 0x800;
    } else if ((b0 & 0xf8) === 0xf0) {
      cp = b0 & 0x07;
      extra = 3;
      min = 0x10000;
    } else {
      throw new Error('Invalid UTF-8 lead byte');
    }
    if (i + extra > bytes.length) throw new Error('Truncated UTF-8 sequence');
    for (let j = 0; j < extra; j++) {
      const bx = bytes[i++] as number;
      if ((bx & 0xc0) !== 0x80) throw new Error('Invalid UTF-8 continuation byte');
      cp = (cp << 6) | (bx & 0x3f);
    }
    if (cp < min || (cp >= 0xd800 && cp <= 0xdfff) || cp > 0x10ffff) {
      throw new Error('Invalid UTF-8 code point');
    }
    out += String.fromCodePoint(cp);
  }
  return out;
}

export function base64urlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = i + 1 < bytes.length ? (bytes[i + 1] as number) : 0;
    const c = i + 2 < bytes.length ? (bytes[i + 2] as number) : 0;
    out += B64URL_ALPHA[a >> 2] as string;
    out += B64URL_ALPHA[((a & 0x03) << 4) | (b >> 4)] as string;
    if (i + 1 < bytes.length) out += B64URL_ALPHA[((b & 0x0f) << 2) | (c >> 6)] as string;
    if (i + 2 < bytes.length) out += B64URL_ALPHA[c & 0x3f] as string;
  }
  return out;
}

export function base64urlDecode(str: string): Uint8Array {
  const rem = str.length % 4;
  if (rem === 1) throw new Error('Invalid base64url length');
  const vals = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const val = code < 128 ? (B64URL_REV[code] ?? -1) : -1;
    if (val < 0) throw new Error('Invalid base64url character');
    vals[i] = val;
  }
  const outLen = Math.floor((str.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let oi = 0;
  for (let i = 0; i < vals.length; i += 4) {
    const v0 = vals[i] as number;
    const v1 = vals[i + 1] as number;
    const v2 = i + 2 < vals.length ? (vals[i + 2] as number) : 0;
    const v3 = i + 3 < vals.length ? (vals[i + 3] as number) : 0;
    if (i + 2 >= vals.length && (v1 & 0x0f) !== 0) throw new Error('Non-zero trailing bits');
    if (i + 3 >= vals.length && i + 2 < vals.length && (v2 & 0x03) !== 0) {
      throw new Error('Non-zero trailing bits');
    }
    out[oi++] = (v0 << 2) | (v1 >> 4);
    if (i + 2 < vals.length) out[oi++] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    if (i + 3 < vals.length) out[oi++] = ((v2 & 0x03) << 6) | v3;
  }
  return out;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function parseEvent(raw: unknown): HapticEvent | null {
  if (!isPlainObject(raw)) return null;
  if (!isChannelId(raw.channel)) return null;
  if (
    typeof raw.startMs !== 'number' ||
    !Number.isFinite(raw.startMs) ||
    typeof raw.durationMs !== 'number' ||
    !Number.isFinite(raw.durationMs) ||
    typeof raw.intensity !== 'number' ||
    !Number.isFinite(raw.intensity)
  ) {
    return null;
  }
  let shape: Shape | undefined;
  if (raw.shape !== undefined) {
    if (typeof raw.shape !== 'string' || !VALID_SHAPES.has(raw.shape as Shape)) return null;
    shape = raw.shape as Shape;
  }
  return shape
    ? {
        channel: raw.channel,
        startMs: raw.startMs,
        durationMs: raw.durationMs,
        intensity: raw.intensity,
        shape,
      }
    : {
        channel: raw.channel,
        startMs: raw.startMs,
        durationMs: raw.durationMs,
        intensity: raw.intensity,
      };
}

function parseCustomPattern(key: string, raw: unknown): Pattern | null {
  if (!isPlainObject(raw)) return null;
  if (raw.id !== key || !ID_RE.test(raw.id)) return null;
  if (typeof raw.name !== 'string' || raw.name.length === 0 || raw.name.length > 120) return null;
  if (typeof raw.description !== 'string' || raw.description.length > 240) return null;
  if (
    !Array.isArray(raw.events) ||
    raw.events.length === 0 ||
    raw.events.length > LIMITS.maxEvents
  ) {
    return null;
  }
  const events: HapticEvent[] = [];
  for (const item of raw.events) {
    const parsed = parseEvent(item);
    if (!parsed) return null;
    events.push(parsed);
  }
  const pattern: Pattern = {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    events,
    builtin: false,
  };
  if (validatePattern(pattern).some((i) => i.severity === 'error')) return null;
  return pattern;
}

export function parseVocabulary(input: unknown): ParseResult {
  if (!isPlainObject(input)) return { ok: false, error: 'Vocabulary must be a JSON object.' };
  if (input.version !== 1) return { ok: false, error: 'Unsupported vocabulary version.' };
  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) {
    return { ok: false, error: 'Vocabulary id is invalid.' };
  }
  if (typeof input.name !== 'string' || input.name.length === 0 || input.name.length > 120) {
    return { ok: false, error: 'Vocabulary name must be 1 to 120 characters.' };
  }
  if (!isPlainObject(input.patterns)) {
    return { ok: false, error: 'Vocabulary patterns must be an object.' };
  }
  const patternKeys = Object.getOwnPropertyNames(input.patterns);
  if (patternKeys.length > 64) {
    return { ok: false, error: 'Too many patterns in vocabulary.' };
  }

  const patterns: Record<string, Pattern> = { ...PATTERNS };
  for (const key of patternKeys) {
    if (FORBIDDEN_KEYS.has(key)) return { ok: false, error: 'Forbidden pattern key.' };
    if (Object.prototype.hasOwnProperty.call(PATTERNS, key)) continue;
    const parsed = parseCustomPattern(key, input.patterns[key]);
    if (!parsed) return { ok: false, error: `Invalid pattern "${key}".` };
    patterns[key] = parsed;
  }

  if (!isPlainObject(input.assignments)) {
    return { ok: false, error: 'Vocabulary assignments must be an object.' };
  }
  const assignments = {} as Record<CueId, string>;
  for (const cue of CUE_IDS) {
    const target = input.assignments[cue];
    if (typeof target !== 'string' || !Object.prototype.hasOwnProperty.call(patterns, target)) {
      return { ok: false, error: `Cue "${cue}" references an unknown pattern.` };
    }
    assignments[cue] = target;
  }

  const vocab: Vocabulary = {
    version: 1,
    id: input.id,
    name: input.name,
    patterns,
    assignments,
  };
  const issues = validateVocabulary(vocab).filter((i) => i.severity === 'error');
  if (issues.length > 0) {
    return { ok: false, error: issues[0]?.message ?? 'Vocabulary validation failed.' };
  }
  return { ok: true, value: vocab };
}

function serializePayload(v: Vocabulary): string {
  const customPatterns: Record<string, Pattern> = {};
  for (const [id, pat] of Object.entries(v.patterns)) {
    if (!Object.prototype.hasOwnProperty.call(PATTERNS, id)) {
      customPatterns[id] = pat;
    }
  }
  return JSON.stringify({
    version: 1,
    id: v.id,
    name: v.name,
    patterns: customPatterns,
    assignments: v.assignments,
  });
}

export async function encodeVocabulary(
  v: Vocabulary,
  compressor?: Compressor,
): Promise<{ payload: string; tooLarge: boolean }> {
  const bytes = utf8Encode(serializePayload(v));
  const payload = compressor
    ? 'z' + base64urlEncode(await compressor.compress(bytes))
    : 'j' + base64urlEncode(bytes);
  return { payload, tooLarge: payload.length > TOO_LARGE_HASH_LEN };
}

export async function decodeVocabulary(
  payload: string,
  compressor?: Compressor,
): Promise<Vocabulary | null> {
  if (!payload || payload.length > MAX_HASH_PAYLOAD_LEN) return null;
  const tag = payload[0];
  if (tag !== 'j' && tag !== 'z') return null;
  if (tag === 'z' && !compressor) return null;
  try {
    const rawBytes = base64urlDecode(payload.slice(1));
    const bytes = tag === 'z' && compressor ? await compressor.decompress(rawBytes) : rawBytes;
    if (bytes.byteLength > MAX_JSON_BYTES) return null;
    const parsed = JSON.parse(utf8Decode(bytes)) as unknown;
    const res = parseVocabulary(parsed);
    return res.ok ? res.value : null;
  } catch {
    return null;
  }
}

export function toHash(payload: string): string {
  return `#v=${payload}`;
}

export function payloadFromHash(hash: string): string | null {
  if (!hash.startsWith('#v=')) return null;
  const payload = hash.slice(3);
  return payload.length > 0 ? payload : null;
}

export function vocabularyToJson(v: Vocabulary): string {
  return serializePayload(v);
}

export function parseVocabularyJson(json: string): ParseResult {
  if (json.length > MAX_JSON_BYTES) {
    return { ok: false, error: 'Vocabulary file is too large.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    return { ok: false, error: 'File is not a valid JSON vocabulary.' };
  }
  return parseVocabulary(parsed);
}
