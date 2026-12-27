import { AppError, ERROR_CODES } from './types.ts';

export const supabaseEnabled = () =>
  Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);

async function call(path: string, body: unknown): Promise<Record<string, any>> {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    const rawMsg = String(
      json.msg || json.error_description || json.message || json.error || 'Authentication failed.',
    );
    const lower = rawMsg.toLowerCase();
    const isDuplicate =
      res.status === 422 || lower.includes('already registered') || lower.includes('already exists');
    const isRateLimit = res.status === 429 || lower.includes('rate limit');
    const status =
      isRateLimit
        ? 429
        : res.status === 400 && lower.includes('invalid login')
          ? 401
          : res.status;
    throw new AppError(
      isDuplicate
        ? ERROR_CODES.INVALID_INPUT
        : isRateLimit
          ? ERROR_CODES.RATE_LIMITED
          : ERROR_CODES.UNAUTHORIZED,
      rawMsg,
      isDuplicate ? 409 : status,
    );
  }
  return json;
}

function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1';
}

function normalizeCallbackOrigin(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves the safe public callback URL (/auth/callback) for Supabase email confirmation links.
 * Prefers a non-localhost APP_URL, then the incoming request's forwarded public origin/host.
 */
export function resolvePublicRedirectUrl(input?: {
  appUrl?: string;
  origin?: string;
  proto?: string;
  host?: string;
}): string | undefined {
  const envUrl = normalizeCallbackOrigin(input?.appUrl ?? process.env.APP_URL);
  if (envUrl && !isLocalHost(envUrl.hostname)) {
    return `${envUrl.origin}/auth/callback`;
  }

  const originUrl = normalizeCallbackOrigin(input?.origin);
  if (originUrl && !isLocalHost(originUrl.hostname)) {
    return `${originUrl.origin}/auth/callback`;
  }

  const rawHost = input?.host?.split(',')[0]?.trim();
  if (rawHost && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)) {
    const rawProto = input?.proto?.split(',')[0]?.trim().toLowerCase();
    const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
    const hostUrl = normalizeCallbackOrigin(`${proto}://${rawHost}`);
    if (hostUrl) {
      return `${hostUrl.origin}/auth/callback`;
    }
  }

  if (originUrl) return `${originUrl.origin}/auth/callback`;
  if (envUrl) return `${envUrl.origin}/auth/callback`;
  return undefined;
}

export const supabaseSignUp = (
  email: string,
  password: string,
  profile: object,
  redirectTo?: string,
) => {
  const qs = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
  return call(`signup${qs}`, { email, password, data: { profile } });
};

export const supabaseSignIn = (email: string, password: string) =>
  call('token?grant_type=password', { email, password });

export async function supabaseVerifyUserToken(accessToken: string): Promise<Record<string, any>> {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok || !json.email) {
    throw new AppError(
      ERROR_CODES.UNAUTHORIZED,
      'This email confirmation link is invalid or has expired. Please sign in or request a new link.',
      401,
    );
  }
  return json;
}

export async function supabaseVerifyTokenHash(
  tokenHash: string,
  type = 'signup',
): Promise<Record<string, any>> {
  const res = await call('verify', { token_hash: tokenHash, type });
  const user = res.user ?? res;
  if (!user?.email) {
    throw new AppError(
      ERROR_CODES.UNAUTHORIZED,
      'This email confirmation link is invalid or has expired.',
      401,
    );
  }
  return user;
}
