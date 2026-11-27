import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';

export async function POST(req: Request) {
  const session = await getPanelSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await req.json();
    const { ids, xtreamUrl } = body as { ids: string[]; xtreamUrl: string };

    if (!Array.isArray(ids) || ids.length === 0 || !xtreamUrl) {
      return NextResponse.json({ error: 'ids and xtreamUrl are required' }, { status: 400 });
    }

    let count = 0;
    for (const id of ids) {
      const updated = session.role === 'master'
        ? await sql`UPDATE "Device" SET "xtreamUrl" = ${xtreamUrl}, "updatedAt" = NOW() WHERE "id" = ${id} RETURNING "id"`
        : await sql`UPDATE "Device" SET "xtreamUrl" = ${xtreamUrl}, "updatedAt" = NOW() WHERE "id" = ${id} AND "resellerId" = ${session.resellerId ?? ''} RETURNING "id"`;
      count += updated.length;
    }

    return NextResponse.json({ success: true, count });
  } catch (error: any) {
    console.error('Error in bulk-update-url:', error);
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}
