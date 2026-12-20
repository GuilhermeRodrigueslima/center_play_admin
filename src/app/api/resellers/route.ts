import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';
import { ensureResellerSchema } from '@/lib/reseller-schema';

export async function GET() {
  const session = await getPanelSession();
  if (!session || session.role !== 'master') return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
  await ensureResellerSchema();
  const rows = await sql`SELECT "id", "username", "name", "isActive", "notes", "monthlyPrice", "maxClients", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt" FROM "Reseller" ORDER BY "createdAt" DESC`;
  return NextResponse.json({ items: rows, serverNow: new Date().toISOString() });
}

export async function POST(req: Request) {
  const session = await getPanelSession();
  if (!session || session.role !== 'master') return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
  try {
    await ensureResellerSchema();
    const { username, password, name, notes, monthlyPrice } = await req.json();
    if (!username || String(username).trim().length < 3 || !password || String(password).length < 6) {
      return NextResponse.json({ error: 'Usuário com 3+ caracteres e senha com 6+ caracteres são obrigatórios' }, { status: 400 });
    }
    if (monthlyPrice === undefined || monthlyPrice === null || String(monthlyPrice).trim() === '') {
      return NextResponse.json({ error: 'Informe o valor mensal do revendedor' }, { status: 400 });
    }
    const price = Number(monthlyPrice);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ error: 'O valor mensal deve ser um número igual ou maior que zero' }, { status: 400 });
    }
    const rows = await sql`
      INSERT INTO "Reseller" ("id", "username", "password", "name", "notes", "isActive", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastRenewalType", "createdAt", "updatedAt")
      VALUES (${crypto.randomUUID()}, ${String(username).trim()}, ${String(password)}, ${name || null}, ${notes || null}, true, ${price}, NOW() + INTERVAL '30 days', NOW(), 'initial', NOW(), NOW())
      RETURNING "id", "username", "name", "isActive", "notes", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
    `;
    return NextResponse.json(rows[0]);
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return NextResponse.json({ error: 'Esse usuário de revendedor já existe' }, { status: 409 });
    console.error('Erro ao criar revendedor:', error);
    return NextResponse.json({ error: 'Erro ao criar revendedor' }, { status: 500 });
  }
}
