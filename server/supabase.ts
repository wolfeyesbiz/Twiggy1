import { AppError, ERROR_CODES } from './types.ts';

export const supabaseEnabled = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);

async function call(path: string, body: unknown): Promise<any> {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_ANON_KEY!, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(ERROR_CODES.UNAUTHORIZED, json.msg || json.error_description || 'Authentication failed.', res.status);
  return json;
}

export const supabaseSignUp = (email: string, password: string, profile: object) =>
  call('signup', { email, password, data: { profile } });
export const supabaseSignIn = (email: string, password: string) =>
  call('token?grant_type=password', { email, password });
