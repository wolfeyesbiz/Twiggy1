import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.ts';
import {
  encryptSensitiveText,
  generateOpaqueToken,
  hashPassword,
  safeDecryptOrPlaceholder,
  sha256Hex,
  verifyPassword,
} from './security.ts';
import {
  AppError,
  CITY_COORDS,
  ERROR_CODES,
  normalizeAllergens,
  normalizeDiet,
  rupeesToPaise,
  type Diet,
  type UserProfile,
} from './types.ts';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  rawToken?: string;
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  let allergens: string[] = [];
  if (typeof row.allergens_json === 'string') {
    try {
      const parsed = JSON.parse(row.allergens_json);
      allergens = normalizeAllergens(Array.isArray(parsed) ? parsed : []);
    } catch {
      allergens = [];
    }
  }
  const budgetPaise = Number(row.default_budget_paise ?? 50000);
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name),
    phone: row.phone_encrypted ? safeDecryptOrPlaceholder(String(row.phone_encrypted)) : '',
    address: row.address_encrypted ? safeDecryptOrPlaceholder(String(row.address_encrypted)) : '',
    city: String(row.city),
    lat: row.lat === null || row.lat === undefined ? null : Number(row.lat),
    lng: row.lng === null || row.lng === undefined ? null : Number(row.lng),
    diet: normalizeDiet(String(row.diet)),
    allergens,
    default_budget_paise: budgetPaise,
    default_budget: budgetPaise / 100,
    is_eval: Boolean(row.is_eval),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

export function createSessionForUser(userId: string): { token: string; expires_at: string } {
  const db = getDb();
  const rawToken = generateOpaqueToken('twg');
  const tokenHash = sha256Hex(rawToken);
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare(
    'INSERT INTO sessions (id, token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(id, tokenHash, userId, expiresAt, now.toISOString());
  return { token: rawToken, expires_at: expiresAt };
}

export function revokeSessionToken(rawToken: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(rawToken));
}

export function resolveUserFromToken(rawToken: string): UserProfile | null {
  if (!rawToken || rawToken.length < 10) return null;
  const db = getDb();
  const tokenHash = sha256Hex(rawToken);
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return getUserById(session.user_id);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return next(
      new AppError(
        ERROR_CODES.UNAUTHORIZED,
        'Authentication required. Provide Authorization: Bearer <token>.',
        401,
      ),
    );
  }
  const user = resolveUserFromToken(token);
  if (!user) {
    return next(
      new AppError(
        ERROR_CODES.UNAUTHORIZED,
        'Invalid or expired authentication token.',
        401,
      ),
    );
  }
  req.user = user;
  req.rawToken = token;
  next();
}

export function registerUser(input: {
  email: string;
  password: string;
  full_name: string;
  city: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}): { user: UserProfile; token: string; expires_at: string } {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    throw new AppError(
      ERROR_CODES.INVALID_INPUT,
      'An account with this email already exists.',
      409,
    );
  }
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const coords = CITY_COORDS[input.city] ?? CITY_COORDS.Bengaluru;
  const allergens = normalizeAllergens(input.allergens);
  const passwordHash = hashPassword(input.password);
  const defaultAddress = `${input.city} Central, India`;

  db.prepare(
    `INSERT INTO users
      (id, email, password_hash, full_name, phone_encrypted, address_encrypted, city, lat, lng, diet, allergens_json, default_budget_paise, is_eval, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(
    userId,
    email,
    passwordHash,
    input.full_name.trim(),
    '',
    encryptSensitiveText(defaultAddress),
    input.city,
    coords.lat,
    coords.lng,
    input.diet,
    JSON.stringify(allergens),
    rupeesToPaise(input.default_budget),
    now,
    now,
  );

  const session = createSessionForUser(userId);
  const user = getUserById(userId)!;
  return { user, token: session.token, expires_at: session.expires_at };
}

export function loginUser(emailRaw: string, password: string): {
  user: UserProfile;
  token: string;
  expires_at: string;
} {
  const db = getDb();
  const email = emailRaw.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
    | Record<string, unknown>
    | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    throw new AppError(
      ERROR_CODES.UNAUTHORIZED,
      'Invalid email or password.',
      401,
    );
  }
  const userId = String(row.id);
  const session = createSessionForUser(userId);
  return { user: mapUserRow(row), token: session.token, expires_at: session.expires_at };
}

export function createEvalUserAndToken(input: {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  address?: string;
  lat?: number;
  lng?: number;
}): { token: string; user: UserProfile; expires_at: string } {
  const db = getDb();
  const userId = crypto.randomUUID();
  const shortId = userId.slice(0, 8);
  const email = `eval-${shortId}@twiggy.local`;
  const now = new Date().toISOString();
  const randomSecret = crypto.randomBytes(24).toString('base64url');
  const passwordHash = hashPassword(randomSecret);
  const cityCoords = CITY_COORDS[input.city] ?? CITY_COORDS.Bengaluru;
  const lat = typeof input.lat === 'number' ? input.lat : cityCoords.lat;
  const lng = typeof input.lng === 'number' ? input.lng : cityCoords.lng;
  const address = input.address?.trim() || `MG Road, ${input.city}`;
  const allergens = normalizeAllergens(input.allergens);

  db.prepare(
    `INSERT INTO users
      (id, email, password_hash, full_name, phone_encrypted, address_encrypted, city, lat, lng, diet, allergens_json, default_budget_paise, is_eval, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(
    userId,
    email,
    passwordHash,
    `Twiggy User (${input.city})`,
    '',
    encryptSensitiveText(address),
    input.city,
    lat,
    lng,
    input.diet,
    JSON.stringify(allergens),
    rupeesToPaise(input.budget),
    now,
    now,
  );

  const session = createSessionForUser(userId);
  const user = getUserById(userId)!;
  return { token: session.token, user, expires_at: session.expires_at };
}

export function updateUserProfile(
  userId: string,
  updates: {
    full_name?: string;
    phone?: string;
    address?: string;
    city?: string;
    lat?: number | null;
    lng?: number | null;
    diet?: Diet;
    allergens?: string[];
    default_budget?: number;
  },
): UserProfile {
  const db = getDb();
  const existing = getUserById(userId);
  if (!existing) {
    throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.', 404);
  }
  const now = new Date().toISOString();
  const nextCity = updates.city ?? existing.city;
  const cityCoords = CITY_COORDS[nextCity];
  const nextLat =
    updates.lat !== undefined
      ? updates.lat
      : updates.city && cityCoords
        ? cityCoords.lat
        : existing.lat;
  const nextLng =
    updates.lng !== undefined
      ? updates.lng
      : updates.city && cityCoords
        ? cityCoords.lng
        : existing.lng;
  const nextAllergens =
    updates.allergens !== undefined
      ? normalizeAllergens(updates.allergens)
      : existing.allergens;
  const nextBudgetPaise =
    updates.default_budget !== undefined
      ? rupeesToPaise(updates.default_budget)
      : existing.default_budget_paise;
  const nextPhoneEnc =
    updates.phone !== undefined
      ? encryptSensitiveText(updates.phone.trim())
      : (db.prepare('SELECT phone_encrypted FROM users WHERE id = ?').get(userId) as { phone_encrypted: string }).phone_encrypted;
  const nextAddressEnc =
    updates.address !== undefined
      ? encryptSensitiveText(updates.address.trim())
      : (db.prepare('SELECT address_encrypted FROM users WHERE id = ?').get(userId) as { address_encrypted: string }).address_encrypted;

  db.prepare(
    `UPDATE users SET
      full_name = ?,
      phone_encrypted = ?,
      address_encrypted = ?,
      city = ?,
      lat = ?,
      lng = ?,
      diet = ?,
      allergens_json = ?,
      default_budget_paise = ?,
      updated_at = ?
     WHERE id = ?`,
  ).run(
    updates.full_name?.trim() ?? existing.full_name,
    nextPhoneEnc,
    nextAddressEnc,
    nextCity,
    nextLat,
    nextLng,
    updates.diet ?? existing.diet,
    JSON.stringify(nextAllergens),
    nextBudgetPaise,
    now,
    userId,
  );

  return getUserById(userId)!;
}

export function sessionForEmail(emailRaw: string) {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(emailRaw.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!row) return null;
  const session = createSessionForUser(String(row.id));
  return { user: mapUserRow(row), token: session.token, expires_at: session.expires_at };
}

