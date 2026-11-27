import { NextResponse } from 'next/server';
import { getPanelSession } from '@/lib/admin-session';
import { sql } from '@/lib/db';
import { ensureResellerSchema } from '@/lib/reseller-schema';

export async function GET() {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    await ensureResellerSchema();

    if (session.role === 'reseller' && session.resellerId) {
      const rows = await sql`
        SELECT "id", "username", "name", "isActive", "notes", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
        FROM "Reseller"
        WHERE "id" = ${session.resellerId}
        LIMIT 1
      `;
      if (!rows[0]) return NextResponse.json({ error: 'Revendedor não encontrado' }, { status: 404 });

      const devicesCount = await sql`
        SELECT COUNT(*)::int as total,
               COUNT(*) FILTER (WHERE "isActive" = true AND ("expiresAt" IS NULL OR "expiresAt" >= NOW()))::int as active,
               COUNT(*) FILTER (WHERE "expiresAt" IS NOT NULL AND "expiresAt" < NOW())::int as expired
        FROM "Device"
        WHERE "resellerId" = ${session.resellerId}
      `;

      const clientsCount = await sql`
        SELECT COUNT(*)::int as total,
               COUNT(*) FILTER (WHERE "isActive" = true AND ("expiresAt" IS NULL OR "expiresAt" >= NOW()))::int as active,
               COUNT(*) FILTER (WHERE "expiresAt" IS NOT NULL AND "expiresAt" < NOW())::int as expired
        FROM "Client"
        WHERE "resellerId" = ${session.resellerId}
      `;

      return NextResponse.json({
        reseller: rows[0],
        devices: devicesCount[0] || { total: 0, active: 0, expired: 0 },
        clients: clientsCount[0] || { total: 0, active: 0, expired: 0 },
      });
    }

    // Role master
    const totalResellers = await sql`SELECT COUNT(*)::int as total FROM "Reseller"`;
    const totalDevices = await sql`SELECT COUNT(*)::int as total FROM "Device"`;
    const totalClients = await sql`SELECT COUNT(*)::int as total FROM "Client"`;

    return NextResponse.json({
      reseller: { username: 'master', name: 'Administrador Master', role: 'master' },
      devices: totalDevices[0] || { total: 0 },
      clients: totalClients[0] || { total: 0 },
      resellers: totalResellers[0] || { total: 0 },
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const { currentPassword, newPassword } = body;

    if (!newPassword || newPassword.trim().length < 6) {
      return NextResponse.json({ error: 'A nova senha deve ter no mínimo 6 caracteres.' }, { status: 400 });
    }

    if (session.role === 'reseller' && session.resellerId) {
      await ensureResellerSchema();
      // Valida senha atual
      const check = await sql`
        SELECT "id" FROM "Reseller"
        WHERE "id" = ${session.resellerId} AND "password" = ${currentPassword ?? ''}
        LIMIT 1
      `;
      if (!check[0]) {
        return NextResponse.json({ error: 'Senha atual incorreta.' }, { status: 400 });
      }

      await sql`
        UPDATE "Reseller"
        SET "password" = ${newPassword.trim()}, "updatedAt" = NOW()
        WHERE "id" = ${session.resellerId}
      `;

      return NextResponse.json({ success: true, message: 'Senha atualizada com sucesso!' });
    }

    return NextResponse.json({ error: 'Senha do administrador master é gerenciada pelas variáveis de ambiente.' }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Erro ao atualizar senha' }, { status: 500 });
  }
}
