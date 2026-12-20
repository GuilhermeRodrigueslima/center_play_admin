import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';
import { parseExpiryInputToIso } from '@/lib/expiry';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { id } = await params;
    const body = await req.json();
    const { deviceKey, name, xtreamUrl, username, password, isActive, expiresAt, notes } = body;
    const cleanDeviceKey = typeof deviceKey === 'string' ? deviceKey.toUpperCase().trim() : '';
    if (!/^(?:[A-Z0-9]{8}|[A-F0-9]{64}|[0-9]{6})$/i.test(cleanDeviceKey)) {
      return NextResponse.json({ error: 'Informe a chave de 8 caracteres exibida no app ou uma chave legada válida.' }, { status: 400 });
    }
    const expDate = parseExpiryInputToIso(expiresAt);
    const devices = session.role === 'master'
      ? await sql`UPDATE "Device" SET "deviceKey" = ${cleanDeviceKey}, "name" = COALESCE(${name}, "name"), "xtreamUrl" = COALESCE(${xtreamUrl}, "xtreamUrl"), "username" = COALESCE(${username}, "username"), "password" = COALESCE(${password}, "password"), "isActive" = COALESCE(${isActive}, "isActive"), "expiresAt" = ${expDate}, "notes" = COALESCE(${notes}, "notes"), "updatedAt" = NOW() WHERE "id" = ${id} RETURNING *`
      : await sql`UPDATE "Device" SET "deviceKey" = ${cleanDeviceKey}, "name" = COALESCE(${name}, "name"), "xtreamUrl" = COALESCE(${xtreamUrl}, "xtreamUrl"), "username" = COALESCE(${username}, "username"), "password" = COALESCE(${password}, "password"), "isActive" = COALESCE(${isActive}, "isActive"), "expiresAt" = ${expDate}, "notes" = COALESCE(${notes}, "notes"), "updatedAt" = NOW() WHERE "id" = ${id} AND "resellerId" = ${session.resellerId ?? ''} RETURNING *`;
    if (!devices[0]) return NextResponse.json({ error: 'Dispositivo não encontrado neste acesso' }, { status: 404 });
    return NextResponse.json(devices[0]);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const rows = session.role === 'master'
    ? await sql`DELETE FROM "Device" WHERE "id" = ${id} RETURNING "id"`
    : await sql`DELETE FROM "Device" WHERE "id" = ${id} AND "resellerId" = ${session.resellerId ?? ''} RETURNING "id"`;
  if (!rows[0]) return NextResponse.json({ error: 'Dispositivo não encontrado neste acesso' }, { status: 404 });
  return NextResponse.json({ success: true });
}
