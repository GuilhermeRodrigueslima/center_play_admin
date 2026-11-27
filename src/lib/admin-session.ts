import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isResellerPanelActive } from '@/lib/reseller-schema';

const sessionCookieName = 'center_play_admin_session';
const encoder = new TextEncoder();
const sessionLifetimeSeconds = 60 * 60 * 24 * 30;

export type PanelRole = 'master' | 'reseller';
export type PanelSession = { role: PanelRole; resellerId?: string };

function toBase64Url(value: Uint8Array | string) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const remainder = normalized.length % 4;
  const padded = remainder === 0 ? normalized : normalized + '='.repeat(4 - remainder);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isAdminAuthConfigured() {
  const password = process.env.ADMIN_PASSWORD?.trim() ?? '';
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  return secret.length >= 32 || password.length >= 8;
}

function getSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  if (secret.length >= 32) return secret;

  // Compatibilidade com instalações antigas que configuraram apenas ADMIN_PASSWORD.
  // ADMIN_SESSION_SECRET continua sendo a opção recomendada e tem prioridade.
  const password = process.env.ADMIN_PASSWORD?.trim() ?? '';
  if (password.length < 8) return null;
  return `center-play-session-v1:${password}`;
}

async function signingKey() {
  const secret = getSessionSecret();
  if (!secret) return null;
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function sign(payload: string) {
  const key = await signingKey();
  if (!key) throw new Error('ADMIN_SESSION_SECRET ausente ou curto demais');
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return toBase64Url(new Uint8Array(signature));
}

export async function createAdminSession(context: PanelSession = { role: 'master' }) {
  const payload = toBase64Url(
    JSON.stringify({ role: context.role, resellerId: context.resellerId, exp: Math.floor(Date.now() / 1000) + sessionLifetimeSeconds }),
  );
  return `${payload}.${await sign(payload)}`;
}

export async function isValidAdminSession(token?: string) {
  if (!token) return false;
  const key = await signingKey();
  if (!key) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  try {
    const validSignature = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(signature),
      encoder.encode(payload),
    );
    if (!validSignature) return false;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as {
      role?: string;
      exp?: number;
    };
    return (decoded.role === 'master' || decoded.role === 'reseller') && typeof decoded.exp === 'number' && decoded.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function matchesConfiguredPassword(inputPassword: string): boolean {
  const configured = process.env.ADMIN_PASSWORD?.trim() ?? '';
  if (!configured || !inputPassword) return false;
  return timingSafeEqual(inputPassword.trim(), configured);
}

export async function checkAdminPassword(password: string): Promise<boolean> {
  return matchesConfiguredPassword(password);
}

export async function isRequestAuthenticated(sessionToken?: string): Promise<boolean> {
  return isValidAdminSession(sessionToken);
}

export async function getPanelSession(): Promise<PanelSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) return null;
  const key = await signingKey();
  if (!key) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  try {
    const valid = await crypto.subtle.verify('HMAC', key, fromBase64Url(signature), encoder.encode(payload));
    if (!valid) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as { role?: PanelRole; resellerId?: string; exp?: number };
    if ((decoded.role !== 'master' && decoded.role !== 'reseller') || !decoded.exp || decoded.exp <= Math.floor(Date.now() / 1000)) return null;
    if (decoded.role === 'reseller' && (!decoded.resellerId || !(await isResellerPanelActive(decoded.resellerId)))) return null;
    return { role: decoded.role, resellerId: decoded.resellerId };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: sessionLifetimeSeconds,
  };
}

export async function requireAdminRequest() {
  const session = await getPanelSession();
  return session ? null : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function requireMasterRequest() {
  const session = await getPanelSession();
  return session?.role === 'master' ? null : NextResponse.json({ error: 'Forbidden' }, { status: session ? 403 : 401 });
}

export { sessionCookieName };
