import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';

async function ensureContentViewTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS "ContentView" (
      "id" TEXT PRIMARY KEY,
      "contentId" TEXT UNIQUE NOT NULL,
      "title" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "posterUrl" TEXT,
      "viewCount" INTEGER NOT NULL DEFAULT 1,
      "lastViewedAt" TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
}

// Retornar lista dos filmes e series mais assistidos
export async function GET(req: Request) {
  try {
    const session = await getPanelSession();
    if (!session || session.role !== 'master') return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
    await ensureContentViewTable();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const limit = parseInt(searchParams.get('limit') || '50');

    let trending;
    if (type) {
      trending = await sql`
        SELECT * FROM "ContentView"
        WHERE "type" = ${type}
        ORDER BY "viewCount" DESC, "lastViewedAt" DESC
        LIMIT ${limit}
      `;
    } else {
      trending = await sql`
        SELECT * FROM "ContentView"
        ORDER BY "viewCount" DESC, "lastViewedAt" DESC
        LIMIT ${limit}
      `;
    }

    return NextResponse.json(trending);
  } catch (error: any) {
    console.error('Error fetching trending content:', error);
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getPanelSession();
    if (!session || session.role !== 'master') {
      return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
    }
    await ensureContentViewTable();
    const body = await req.json().catch(() => ({}));
    const ids: string[] = Array.isArray(body?.ids)
      ? body.ids.map((v: unknown) => String(v)).filter(Boolean)
      : body?.id
        ? [String(body.id)]
        : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: 'Informe ao menos um id para remover' }, { status: 400 });
    }

    await sql`DELETE FROM "ContentView" WHERE "id" = ANY(${ids})`;
    return NextResponse.json({ success: true, deleted: ids.length });
  } catch (error: any) {
    console.error('Error deleting trending content:', error);
    return NextResponse.json({ error: error?.message || 'Database error' }, { status: 500 });
  }
}
