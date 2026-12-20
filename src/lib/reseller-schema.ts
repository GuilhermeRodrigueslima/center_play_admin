import { sql } from '@/lib/db';

let schemaReady: Promise<void> | null = null;

export function ensureResellerSchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS "Reseller" (
          "id" TEXT PRIMARY KEY,
          "username" TEXT NOT NULL UNIQUE,
          "password" TEXT NOT NULL,
          "name" TEXT,
          "isActive" BOOLEAN NOT NULL DEFAULT true,
          "notes" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "monthlyPrice" NUMERIC(10,2)`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "subscriptionExpiresAt" TIMESTAMP(3)`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "lastRenewalAt" TIMESTAMP(3)`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "lastPaymentAt" TIMESTAMP(3)`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "lastPaymentAmount" NUMERIC(10,2)`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "lastRenewalType" TEXT`;
      await sql`ALTER TABLE "Reseller" ADD COLUMN IF NOT EXISTS "maxClients" INTEGER`;
      await sql`ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "resellerId" TEXT`;
      await sql`ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "resellerId" TEXT`;
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

/** Revendedores sem vencimento definido são legados e permanecem ativos até o master iniciar a cobrança. */
export async function isResellerPanelActive(resellerId?: string | null) {
  if (!resellerId) return true;
  await ensureResellerSchema();
  const rows = await sql`
    SELECT "isActive" AND ("subscriptionExpiresAt" IS NULL OR "subscriptionExpiresAt" > NOW()) AS "allowed"
    FROM "Reseller"
    WHERE "id" = ${resellerId}
    LIMIT 1
  `;
  return rows[0]?.allowed === true;
}

/** O revendedor perde o painel na data; os clientes mantêm acesso somente durante os três dias de tolerância. */
export async function areResellerClientsActive(resellerId?: string | null) {
  if (!resellerId) return true;
  await ensureResellerSchema();
  const rows = await sql`
    SELECT "isActive" AND (
      "subscriptionExpiresAt" IS NULL OR NOW() <= "subscriptionExpiresAt" + INTERVAL '3 days'
    ) AS "allowed"
    FROM "Reseller"
    WHERE "id" = ${resellerId}
    LIMIT 1
  `;
  return rows[0]?.allowed === true;
}
