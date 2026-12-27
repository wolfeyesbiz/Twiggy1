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

export const supabaseSignUp = (email: string, password: string, profile: object) =>
  call('signup', { email, password, data: { profile } });

export const supabaseSignIn = (email: string, password: string) =>
  call('token?grant_type=password', { email, password });
