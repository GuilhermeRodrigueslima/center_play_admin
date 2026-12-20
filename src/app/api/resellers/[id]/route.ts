import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getPanelSession } from '@/lib/admin-session';
import { ensureResellerSchema } from '@/lib/reseller-schema';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPanelSession();
  if (!session || session.role !== 'master') return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
  try {
    await ensureResellerSchema();
    const { id } = await params;
    const body = await req.json();
    const action = typeof body.action === 'string' ? body.action : '';

    if (action) {
      if (!['start-cycle', 'renew-paid', 'renew-trust'].includes(action)) {
        return NextResponse.json({ error: 'Ação de cobrança inválida' }, { status: 400 });
      }
      const existing = await sql`
        SELECT "id", "isActive", "monthlyPrice", "subscriptionExpiresAt"
        FROM "Reseller" WHERE "id" = ${id} LIMIT 1
      `;
      if (!existing[0]) return NextResponse.json({ error: 'Revendedor não encontrado' }, { status: 404 });
      if (existing[0].isActive !== true) return NextResponse.json({ error: 'Reative primeiro o acesso administrativo deste revendedor.' }, { status: 409 });
      if (existing[0].monthlyPrice === null || existing[0].monthlyPrice === undefined) {
        return NextResponse.json({ error: 'Configure o valor mensal antes de iniciar ou renovar a cobrança.' }, { status: 400 });
      }

      let rows;
      if (action === 'start-cycle') {
        rows = await sql`
          UPDATE "Reseller"
          SET "subscriptionExpiresAt" = NOW() + INTERVAL '30 days', "lastRenewalAt" = NOW(), "lastRenewalType" = 'initial', "updatedAt" = NOW()
          WHERE "id" = ${id} AND "subscriptionExpiresAt" IS NULL
          RETURNING "id", "username", "name", "isActive", "notes", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
        `;
      } else if (action === 'renew-paid') {
        rows = await sql`
          UPDATE "Reseller"
          SET "subscriptionExpiresAt" = GREATEST(COALESCE("subscriptionExpiresAt", NOW()), NOW()) + INTERVAL '30 days',
              "lastRenewalAt" = NOW(), "lastPaymentAt" = NOW(), "lastPaymentAmount" = "monthlyPrice", "lastRenewalType" = 'paid', "updatedAt" = NOW()
          WHERE "id" = ${id}
          RETURNING "id", "username", "name", "isActive", "notes", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
        `;
      } else {
        rows = await sql`
          UPDATE "Reseller"
          SET "subscriptionExpiresAt" = GREATEST("subscriptionExpiresAt", NOW()) + INTERVAL '30 days',
              "lastRenewalAt" = NOW(), "lastRenewalType" = 'trust', "updatedAt" = NOW()
          WHERE "id" = ${id}
            AND "isActive" = true
            AND "subscriptionExpiresAt" IS NOT NULL
            AND "subscriptionExpiresAt" <= NOW()
            AND NOW() <= "subscriptionExpiresAt" + INTERVAL '3 days'
          RETURNING "id", "username", "name", "isActive", "notes", "monthlyPrice", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
        `;
      }
      if (!rows[0]) {
        if (action === 'start-cycle') return NextResponse.json({ error: 'A cobrança já foi iniciada para este revendedor.' }, { status: 409 });
        if (action === 'renew-trust') return NextResponse.json({ error: 'A renovação em confiança só pode ser usada do vencimento até três dias depois.' }, { status: 409 });
        return NextResponse.json({ error: 'Não foi possível renovar este revendedor.' }, { status: 409 });
      }
      return NextResponse.json(rows[0]);
    }

    const hasPrice = Object.prototype.hasOwnProperty.call(body, 'monthlyPrice');
    const price = hasPrice ? Number(body.monthlyPrice) : null;
    if (hasPrice && (body.monthlyPrice === null || String(body.monthlyPrice).trim() === '' || !Number.isFinite(price) || price! < 0)) {
      return NextResponse.json({ error: 'O valor mensal deve ser um número igual ou maior que zero' }, { status: 400 });
    }
    const hasMaxClients = Object.prototype.hasOwnProperty.call(body, 'maxClients');
    const maxClients = hasMaxClients && body.maxClients !== null && String(body.maxClients).trim() !== ''
      ? Math.max(0, Math.floor(Number(body.maxClients)))
      : null;
    if (hasMaxClients && maxClients !== null && !Number.isFinite(maxClients)) {
      return NextResponse.json({ error: 'Limite de clientes inválido' }, { status: 400 });
    }
    if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
      return NextResponse.json({ error: 'Status inválido' }, { status: 400 });
    }
    if (body.password !== undefined && String(body.password).length < 6) {
      return NextResponse.json({ error: 'A senha deve ter no mínimo 6 caracteres' }, { status: 400 });
    }

    const rows = await sql`
      UPDATE "Reseller" SET
        "isActive" = COALESCE(${body.isActive ?? null}, "isActive"),
        "password" = COALESCE(${body.password || null}, "password"),
        "name" = COALESCE(${body.name ?? null}, "name"),
        "notes" = COALESCE(${body.notes ?? null}, "notes"),
        "monthlyPrice" = COALESCE(${price}, "monthlyPrice"),
        "maxClients" = CASE WHEN ${hasMaxClients} THEN ${maxClients} ELSE "maxClients" END,
        "updatedAt" = NOW()
      WHERE "id" = ${id}
      RETURNING "id", "username", "name", "isActive", "notes", "monthlyPrice", "maxClients", "subscriptionExpiresAt", "lastRenewalAt", "lastPaymentAt", "lastPaymentAmount", "lastRenewalType", "createdAt"
    `;
    if (!rows[0]) return NextResponse.json({ error: 'Revendedor não encontrado' }, { status: 404 });
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('Erro ao atualizar revendedor:', error);
    return NextResponse.json({ error: 'Erro ao atualizar revendedor' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getPanelSession();
  if (!session || session.role !== 'master') return NextResponse.json({ error: 'Acesso restrito ao master' }, { status: 403 });
  try {
    await ensureResellerSchema();
    const { id } = await params;
    // Desvincular clientes e dispositivos do revendedor antes de remover
    await sql`UPDATE "Client" SET "resellerId" = NULL WHERE "resellerId" = ${id}`;
    await sql`UPDATE "Device" SET "resellerId" = NULL WHERE "resellerId" = ${id}`;
    const result = await sql`DELETE FROM "Reseller" WHERE "id" = ${id} RETURNING "id"`;
    if (!result[0]) return NextResponse.json({ error: 'Revendedor não encontrado' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro ao excluir revendedor:', error);
    return NextResponse.json({ error: 'Erro ao excluir revendedor' }, { status: 500 });
  }
}
