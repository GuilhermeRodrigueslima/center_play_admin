import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { NextResponse } from 'next/server';
import { getPanelSession } from '@/lib/admin-session';

export const runtime = 'nodejs';

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0];
  const version = isIP(normalized);
  if (version === 4) {
    const octets = normalized.split('.').map(Number);
    const [a, b] = octets;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0) || a >= 240;
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1' || normalized.startsWith('::ffff:')) return true;
    const first = parseInt(normalized.split(':')[0] || '0', 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00;
  }
  return true;
}

function validXtreamUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw.trim());
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname ||
        url.username || url.password || url.search || url.hash) return null;
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) return null;
    return url;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const url = validXtreamUrl(body?.xtreamUrl);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    if (!url || !username || !password || username.length > 256 || password.length > 256) {
      return NextResponse.json({ error: 'Dados do servidor ou credenciais inválidos.' }, { status: 400 });
    }

    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
    if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
      return NextResponse.json({ error: 'Este endereço de servidor não pode ser consultado.' }, { status: 400 });
    }

    const endpoint = new URL('player_api.php', url.href.endsWith('/') ? url : `${url.href}/`);
    endpoint.searchParams.set('username', username);
    endpoint.searchParams.set('password', password);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'CenterPlay-Panel/1.0' },
        redirect: 'manual',
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (error) {
      clearTimeout(timeout);
      throw error;
    }
    if (!response.ok || response.status >= 300) {
      clearTimeout(timeout);
      return NextResponse.json({ error: 'O servidor Xtream não respondeu com sucesso.' }, { status: 422 });
    }

    const reader = response.body?.getReader();
    if (!reader) {
      clearTimeout(timeout);
      return NextResponse.json({ error: 'Resposta inválida do servidor Xtream.' }, { status: 422 });
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 64 * 1024) {
        clearTimeout(timeout);
        await reader.cancel();
        return NextResponse.json({ error: 'Resposta inesperadamente grande do servidor Xtream.' }, { status: 422 });
      }
      chunks.push(value);
    }
    clearTimeout(timeout);
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    const payload = JSON.parse(text);
    const userInfo = payload?.user_info;
    if (!userInfo || ![1, '1', true].includes(userInfo.auth)) {
      return NextResponse.json({ error: 'Credenciais não autorizadas pelo servidor Xtream.' }, { status: 422 });
    }

    const rawExpiry = userInfo.exp_date;
    const expirySeconds = rawExpiry == null || rawExpiry === '' ? 0 : Number(rawExpiry);
    const expiresAt = Number.isFinite(expirySeconds) && expirySeconds > 0
      ? new Date(expirySeconds * 1000).toISOString()
      : null;
    return NextResponse.json({ expiresAt, unlimited: expiresAt === null });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return NextResponse.json(
      { error: timedOut ? 'A consulta ao servidor excedeu o tempo limite.' : 'Não foi possível consultar a validade no servidor Xtream.' },
      { status: 422 },
    );
  }
}
