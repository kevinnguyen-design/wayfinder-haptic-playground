import { describe, expect, it } from 'vitest';
import {
  base64urlDecode,
  base64urlEncode,
  decodeVocabulary,
  encodeVocabulary,
  parseVocabulary,
  parseVocabularyJson,
  payloadFromHash,
  toHash,
  utf8Decode,
  utf8Encode,
  vocabularyToJson,
  type Compressor,
} from './codec';
import { DEFAULT_VOCABULARY, PRESETS } from './data/vocabularies';
import { PATTERNS } from './data/patterns';
import type { Pattern, Vocabulary } from './types';

// Test-only: Node exposes the same CompressionStream the browser adapter will use.
async function pipe(data: Uint8Array, t: ReadableWritablePair<Uint8Array, BufferSource>) {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const deflate: Compressor = {
  compress: (d) => pipe(d, new CompressionStream('deflate-raw')),
  decompress: (d) => pipe(d, new DecompressionStream('deflate-raw')),
};

const custom = (id: string, n = 2): Pattern => ({
  id,
  name: `Custom ${id} – café ✓`,
  description: 'made in the editor',
  builtin: false,
  events: Array.from({ length: n }, (_, i) => ({
    channel: 'armband' as const,
    startMs: i * 150,
    durationMs: 80,
    intensity: 0.5,
    shape: 'rampDown' as const,
  })),
});

const withCustom = (count: number, events = 2): Vocabulary => {
  const extra = Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`my-${i}`, custom(`my-${i}`, events)]),
  );
  return {
    version: 1,
    id: 'mine',
    name: 'My vocabulary',
    patterns: { ...PATTERNS, ...extra },
    assignments: { ...DEFAULT_VOCABULARY.assignments, arrive: 'my-0' },
  };
};

describe('byte helpers', () => {
  it('round-trips every byte through base64url with URL-safe characters only', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const s = base64urlEncode(bytes);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(base64urlDecode(s)).toEqual(bytes);
  });

  it('rejects invalid base64url', () => {
    expect(() => base64urlDecode('ab+c')).toThrow();
    expect(() => base64urlDecode('a')).toThrow();
  });

  it('round-trips UTF-8 text', () => {
    const s = 'Wayfinder – café ✓ 🦶';
    expect(utf8Decode(utf8Encode(s))).toBe(s);
  });

  it('rejects invalid UTF-8', () => {
    expect(() => utf8Decode(Uint8Array.from([0xc3]))).toThrow();
    expect(() => utf8Decode(Uint8Array.from([0xff, 0x41]))).toThrow();
  });
});

describe('share payload round trip', () => {
  it.each(PRESETS.map((v) => [v.name, v] as const))('%s survives uncompressed', async (_n, v) => {
    const { payload } = await encodeVocabulary(v);
    expect(await decodeVocabulary(payload)).toEqual(v);
  });

  it('survives compression and stays under 2 KB with custom patterns', async () => {
    const v = withCustom(3);
    const { payload, tooLarge } = await encodeVocabulary(v, deflate);
    expect(payload.startsWith('z')).toBe(true);
    expect(payload.length).toBeLessThan(2048);
    expect(tooLarge).toBe(false);
    expect(await decodeVocabulary(payload, deflate)).toEqual(v);
  });

  it('keeps built-in patterns out of the payload', async () => {
    const { payload } = await encodeVocabulary(DEFAULT_VOCABULARY);
    const json = utf8Decode(base64urlDecode(payload.slice(1)));
    expect(JSON.parse(json).patterns).toEqual({});
  });

  it('flags payloads over about 6 KB', async () => {
    const { tooLarge } = await encodeVocabulary(withCustom(40, 8));
    expect(tooLarge).toBe(true);
  });

  it('builds and reads the hash', async () => {
    const { payload } = await encodeVocabulary(DEFAULT_VOCABULARY);
    const hash = toHash(payload);
    expect(hash.startsWith('#v=')).toBe(true);
    expect(payloadFromHash(hash)).toBe(payload);
    expect(payloadFromHash('')).toBeNull();
    expect(payloadFromHash('#section-2')).toBeNull();
  });
});

describe('hostile input', () => {
  const enc = (value: unknown) => 'j' + base64urlEncode(utf8Encode(JSON.stringify(value)));
  const good = JSON.parse(vocabularyToJson(withCustom(1))) as Record<string, unknown>;

  it.each([
    ['empty', ''],
    ['unknown format flag', 'q' + 'AAAA'],
    ['not base64url', 'j%%%%'],
    ['invalid UTF-8', 'j' + base64urlEncode(Uint8Array.from([0xff, 0xfe]))],
    ['not JSON', 'j' + base64urlEncode(utf8Encode('hello'))],
    ['compressed without a decompressor', 'zAAAA'],
    ['oversized payload', 'j' + 'A'.repeat(20_000)],
  ])('returns null for %s', async (_label, payload) => {
    expect(await decodeVocabulary(payload)).toBeNull();
  });

  it('returns null for garbage passed to the decompressor', async () => {
    expect(
      await decodeVocabulary('z' + base64urlEncode(Uint8Array.from([1, 2, 3])), deflate),
    ).toBeNull();
  });

  it.each([
    ['an array', []],
    ['null', null],
    ['wrong version', { ...good, version: 2 }],
    ['missing assignments', { ...good, assignments: undefined }],
    [
      'assignment to a missing pattern',
      { ...good, assignments: { ...DEFAULT_VOCABULARY.assignments, arrive: 'ghost' } },
    ],
    ['bad id', { ...good, id: '../../etc' }],
    ['overlong name', { ...good, name: 'x'.repeat(500) }],
    ['pattern key mismatch', { ...good, patterns: { 'my-0': { ...custom('other') } } }],
    [
      'too many events',
      {
        ...good,
        patterns: {
          'my-0': {
            ...custom('my-0'),
            events: Array.from({ length: 1000 }, () => custom('x').events[0]),
          },
        },
      },
    ],
    [
      'unknown channel',
      {
        ...good,
        patterns: {
          'my-0': {
            ...custom('my-0'),
            events: [{ channel: 'nose', startMs: 0, durationMs: 80, intensity: 0.5 }],
          },
        },
      },
    ],
    [
      'string numbers',
      {
        ...good,
        patterns: {
          'my-0': {
            ...custom('my-0'),
            events: [{ channel: 'armband', startMs: '0', durationMs: 80, intensity: 0.5 }],
          },
        },
      },
    ],
    [
      'unknown shape',
      {
        ...good,
        patterns: {
          'my-0': {
            ...custom('my-0'),
            events: [
              { channel: 'armband', startMs: 0, durationMs: 80, intensity: 0.5, shape: 'spiky' },
            ],
          },
        },
      },
    ],
    [
      'invalid pattern timing',
      {
        ...good,
        patterns: {
          'my-0': {
            ...custom('my-0'),
            events: [{ channel: 'armband', startMs: 0, durationMs: 5000, intensity: 0.5 }],
          },
        },
      },
    ],
  ])('rejects %s', async (_label, value) => {
    expect(await decodeVocabulary(enc(value))).toBeNull();
    expect(parseVocabulary(value).ok).toBe(false);
  });

  it('cannot pollute prototypes through pattern keys', () => {
    const json = vocabularyToJson(withCustom(1)).replace('"my-0":', '"__proto__":');
    const result = parseVocabularyJson(json);
    expect(result.ok).toBe(false);
    expect(({} as Record<string, unknown>).events).toBeUndefined();
  });

  it('restores canonical built-ins when a payload tries to redefine one', () => {
    const spoof = {
      ...good,
      patterns: {
        ...(good.patterns as object),
        'double-L': { ...custom('double-L'), name: 'Hacked' },
      },
    };
    const result = parseVocabulary(spoof);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.patterns['double-L']).toBe(PATTERNS['double-L']);
  });

  it('marks imported custom patterns as not built-in', () => {
    const lying = {
      ...good,
      patterns: { 'my-0': { ...custom('my-0'), builtin: true } },
    };
    const result = parseVocabulary(lying);
    expect(result.ok && result.value.patterns['my-0']?.builtin).toBe(false);
  });

  it('drops unknown fields', () => {
    const result = parseVocabulary({ ...good, extra: '<script>' });
    expect(result.ok && 'extra' in result.value).toBe(false);
  });
});

describe('JSON import/export', () => {
  it('round-trips through JSON text', () => {
    const v = withCustom(2);
    const result = parseVocabularyJson(vocabularyToJson(v));
    expect(result).toEqual({ ok: true, value: v });
  });

  it('gives a friendly error for a broken file', () => {
    const result = parseVocabularyJson('{ not json');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/not a valid/i);
  });

  it('gives a friendly error for oversize files', () => {
    expect(parseVocabularyJson('x'.repeat(300_000)).ok).toBe(false);
  });
});
