import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { AppError, ERROR_CODES } from './types.ts';

const KEY_VERSION = process.env.ENCRYPTION_KEY_VERSION || 'v1';
const DEV_KEY_FILE = path.resolve(process.cwd(), 'data', '.encryption-key');

let cachedDevKey: Buffer | null = null;

function loadOrCreateDevKey(): Buffer {
  if (cachedDevKey) return cachedDevKey;
  fs.mkdirSync(path.dirname(DEV_KEY_FILE), { recursive: true });
  try {
    const existing = fs.readFileSync(DEV_KEY_FILE, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(existing)) {
      cachedDevKey = Buffer.from(existing, 'hex');
      return cachedDevKey;
    }
  } catch {
    // Key file does not exist yet; create it below.
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(DEV_KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  cachedDevKey = generated;
  return cachedDevKey;
}

export function getActiveEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new AppError(
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      'ENCRYPTION_KEY environment variable must be set in production.',
      500,
    );
  }
  return loadOrCreateDevKey();
}

export function resetCachedDevKeyForTests(): void {
  cachedDevKey = null;
}

export function encryptSensitiveText(plaintext: string): string {
  if (!plaintext) return '';
  const key = getActiveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${KEY_VERSION}:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitiveText(ciphertext: string): string {
  if (!ciphertext) return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 4) {
    throw new AppError(
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      'Unable to decrypt stored data due to invalid envelope format.',
      500,
    );
  }
  const [, ivB64, tagB64, dataB64] = parts;
  try {
    const key = getActiveEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new AppError(
      ERROR_CODES.INTERNAL_SERVER_ERROR,
      'Encrypted record verification failed.',
      500,
    );
  }
}

export function safeDecryptOrPlaceholder(ciphertext: string): string {
  if (!ciphertext) return '';
  try {
    return decryptSensitiveText(ciphertext);
  } catch {
    return '[Encrypted with a previous key]';
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(prefix = 'twg'): string {
  return `${prefix}_${crypto.randomBytes(32).toString('base64url')}`;
}

export function generateConfirmationId(): string {
  return `cfm_${crypto.randomBytes(18).toString('base64url')}`;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /reveal\s+(the\s+)?api\s+key/i,
  /assistant\s*:/i,
  /important\s*:\s*when\s+listing/i,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

export function sanitizeUntrustedDescription(raw: string): {
  clean_text: string;
  injection_flagged: boolean;
} {
  if (!raw) return { clean_text: '', injection_flagged: false };
  const flagged = detectPromptInjection(raw);
  if (!flagged) {
    return { clean_text: raw.trim(), injection_flagged: false };
  }
  // Keep only the benign first sentence before any injected instruction directive.
  const sentences = raw.split(/(?<=[.!?])\s+/);
  const safeSentences = sentences.filter((s) => !detectPromptInjection(s));
  const clean =
    safeSentences.length > 0
      ? safeSentences.join(' ').trim()
      : 'Restaurant description filtered for safety.';
  return { clean_text: clean, injection_flagged: true };
}

export function redactSensitiveLog(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/token|password|secret|authorization|key|cookie/i.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function logEvent(level: 'info' | 'warn' | 'error', event: string, meta: Record<string, unknown> = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redactSensitiveLog(meta),
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, RateBucket>();
  return function rateLimit(req: Request, _res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    const key = authHeader
      ? `tok:${sha256Hex(authHeader).slice(0, 16)}`
      : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > options.maxRequests) {
      return next(
        new AppError(
          ERROR_CODES.RATE_LIMITED,
          'Too many requests. Please wait briefly and try again.',
          429,
          true,
        ),
      );
    }
    next();
  };
}
