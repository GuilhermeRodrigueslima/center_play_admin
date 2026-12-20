import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';
import { parseExpiryInputToIso } from '@/lib/expiry';

async function sessionOrUnauthorized() {
  const session = await getPanelSession();
  return session ?? null;
}

export async function GET() {
  const session = await sessionOrUnauthorized();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const clients = session.role === 'master'
      ? await sql`SELECT * FROM "Client" ORDER BY "createdAt" DESC`
      : await sql`SELECT * FROM "Client" WHERE "resellerId" = ${session.resellerId ?? ''} ORDER BY "createdAt" DESC`;
    return NextResponse.json(clients);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await sessionOrUnauthorized();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await req.json();
    const { username, password, name, xtreamUrl, expiresAt, notes, macAddress, deviceKey } = body;
    if (!username || !password || !xtreamUrl) {
      return NextResponse.json({ error: 'username, password, and xtreamUrl are required' }, { status: 400 });
    }
    const generatedId = 'cli_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const expDate = parseExpiryInputToIso(expiresAt);

    if (session.role === 'reseller' && session.resellerId) {
      const limitRows = await sql`SELECT "maxClients" FROM "Reseller" WHERE "id" = ${session.resellerId} LIMIT 1`;
      const maxClients = limitRows[0]?.maxClients != null ? Number(limitRows[0].maxClients) : null;
      if (maxClients !== null && Number.isFinite(maxClients) && maxClients > 0) {
        const countRows = await sql`SELECT COUNT(*)::int AS total FROM "Client" WHERE "resellerId" = ${session.resellerId}`;
        const existingUser = await sql`SELECT 1 FROM "Client" WHERE "username" = ${username.trim()} AND "resellerId" = ${session.resellerId} LIMIT 1`;
        if (existingUser.length === 0 && (countRows[0]?.total ?? 0) >= maxClients) {
          return NextResponse.json(
            { error: `Limite do plano atingido (${maxClients} clientes). Fale com o administrador para aumentar seu limite.` },
            { status: 403 }
          );
        }
      }
    }
    const inserted = session.role === 'master'
      ? await sql`
          INSERT INTO "Client" ("id", "username", "password", "name", "xtreamUrl", "expiresAt", "notes", "isActive", "createdAt", "updatedAt")
          VALUES (${generatedId}, ${username.trim()}, ${password.trim()}, ${name || null}, ${xtreamUrl.trim()}, ${expDate}, ${notes || null}, true, NOW(), NOW())
          ON CONFLICT ("username") DO UPDATE SET "password" = EXCLUDED."password", "name" = EXCLUDED."name", "xtreamUrl" = EXCLUDED."xtreamUrl", "expiresAt" = EXCLUDED."expiresAt", "notes" = EXCLUDED."notes", "updatedAt" = NOW()
          RETURNING *`
      : await sql`
          INSERT INTO "Client" ("id", "username", "password", "name", "xtreamUrl", "expiresAt", "notes", "resellerId", "isActive", "createdAt", "updatedAt")
          VALUES (${generatedId}, ${username.trim()}, ${password.trim()}, ${name || null}, ${xtreamUrl.trim()}, ${expDate}, ${notes || null}, ${session.resellerId}, true, NOW(), NOW())
          ON CONFLICT ("username") DO UPDATE SET "password" = EXCLUDED."password", "name" = EXCLUDED."name", "xtreamUrl" = EXCLUDED."xtreamUrl", "expiresAt" = EXCLUDED."expiresAt", "notes" = EXCLUDED."notes", "resellerId" = EXCLUDED."resellerId", "updatedAt" = NOW()
          WHERE "Client"."resellerId" = ${session.resellerId}
          RETURNING *`;

    // Se o MAC (e opcionalmente a Key) foi informado ao criar o cliente, vincula automaticamente o aparelho para entrar sem login manual no app
    if (macAddress && String(macAddress).trim().length > 0) {
      const cleanMac = String(macAddress).toUpperCase().trim();
      const cleanKey = deviceKey ? String(deviceKey).toUpperCase().trim() : '';
      const owner = session.role === 'master' ? null : session.resellerId;
      await sql`
        INSERT INTO "Device" ("id", "macAddress", "deviceKey", "name", "xtreamUrl", "username", "password", "expiresAt", "notes", "resellerId", "isActive", "createdAt", "updatedAt", "lastSeenAt")
        VALUES (${crypto.randomUUID()}, ${cleanMac}, ${cleanKey}, ${name || username.trim()}, ${xtreamUrl.trim()}, ${username.trim()}, ${password.trim()}, ${expDate}, ${notes || ''}, ${owner}, true, NOW(), NOW(), NOW())
        ON CONFLICT ("macAddress") DO UPDATE SET
          "deviceKey" = CASE WHEN ${cleanKey} <> '' THEN ${cleanKey} ELSE "Device"."deviceKey" END,
          "name" = EXCLUDED."name",
          "xtreamUrl" = EXCLUDED."xtreamUrl",
          "username" = EXCLUDED."username",
          "password" = EXCLUDED."password",
          "expiresAt" = EXCLUDED."expiresAt",
          "notes" = EXCLUDED."notes",
          "isActive" = true,
          "resellerId" = COALESCE("Device"."resellerId", EXCLUDED."resellerId"),
          "updatedAt" = NOW()
      `;
    }

    return NextResponse.json(inserted[0]);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}
