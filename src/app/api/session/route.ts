import { NextResponse } from 'next/server';
import { getPanelSession } from '@/lib/admin-session';
import { sql } from '@/lib/db';
import { ensureResellerSchema } from '@/lib/reseller-schema';

export async function GET() {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let username = 'Master';
  let name = 'Administrador Geral';

  if (session.role === 'reseller' && session.resellerId) {
    try {
      await ensureResellerSchema();
      const rows = await sql`
        SELECT "username", "name" FROM "Reseller" WHERE "id" = ${session.resellerId} LIMIT 1
      `;
      if (rows[0]) {
        username = rows[0].username;
        name = rows[0].name || rows[0].username;
      }
    } catch (_) {}
  }

  return NextResponse.json({
    role: session.role,
    resellerId: session.resellerId,
    username,
    name,
  });
}
