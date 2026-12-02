import type { z } from 'zod';

const MAX_SHARE_TOKEN_LEN = 2048;
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Encode(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

function utf8Decode(bytes: number[]): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++] ?? 0;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else {
      const b1 = bytes[i++] ?? 0;
      const b2 = bytes[i++] ?? 0;
      const b3 = bytes[i++] ?? 0;
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

function toBase64Url(str: string): string {
  const bytes = utf8Encode(str);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triple >> 18) & 0x3f] ?? '';
    out += B64_ALPHABET[(triple >> 12) & 0x3f] ?? '';
    if (hasB1) out += B64_ALPHABET[(triple >> 6) & 0x3f] ?? '';
    if (hasB2) out += B64_ALPHABET[triple & 0x3f] ?? '';
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function fromBase64Url(token: string): string {
  const std = token.replace(/-/g, '+').replace(/_/g, '/');
  const bytes: number[] = [];
  for (let i = 0; i < std.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(std[i] ?? '');
    const c1 = B64_ALPHABET.indexOf(std[i + 1] ?? '');
    const c2Char = std[i + 2];
    const c3Char = std[i + 3];
    const c2 = c2Char ? B64_ALPHABET.indexOf(c2Char) : -1;
    const c3 = c3Char ? B64_ALPHABET.indexOf(c3Char) : -1;
    if (c0 < 0 || c1 < 0) {
      throw new Error('Invalid base64url character');
    }
    const triple = (c0 << 18) | (c1 << 12) | (Math.max(c2, 0) << 6) | Math.max(c3, 0);
    bytes.push((triple >> 16) & 0xff);
    if (c2 >= 0) bytes.push((triple >> 8) & 0xff);
    if (c3 >= 0) bytes.push(triple & 0xff);
  }
  return utf8Decode(bytes);
}

/**
 * Encodes a simulation configuration into a safe `#s=<token>` fragment.
 */
export function encodeShareState<T extends Record<string, unknown>>(state: T): string {
  const json = JSON.stringify({ v: 1, ...state });
  const token = toBase64Url(json);
  if (token.length > MAX_SHARE_TOKEN_LEN) {
    throw new Error('Share state exceeds maximum URL length');
  }
  return `s=${token}`;
}

/**
 * Decodes and Zod-validates untrusted `#s=...` URL hash fragments, falling back cleanly on error.
 */
export function decodeShareState<T extends z.ZodTypeAny>(
  hash: string,
  schema: T,
  fallback: z.infer<T>,
): z.infer<T> {
  try {
    const clean = hash.startsWith('#') ? hash.slice(1) : hash;
    const match = clean.match(/(?:^|&)s=([A-Za-z0-9_-]+)/);
    const token = match?.[1];
    if (!token || token.length > MAX_SHARE_TOKEN_LEN) {
      return fallback;
    }
    const raw = JSON.parse(fromBase64Url(token));
    const parsed = schema.safeParse(raw);
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}
