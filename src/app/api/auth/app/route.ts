import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { areResellerClientsActive, ensureResellerSchema } from '@/lib/reseller-schema';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
    }

    const cleanUser = String(username).trim();
    const cleanPass = String(password).trim();
    await ensureResellerSchema();

    // 1. Procura na tabela Client (acesso cadastrado manualmente pelo admin)
    const clients = await sql`
      SELECT * FROM "Client"
      WHERE "username" = ${cleanUser}
      LIMIT 1
    `;

    if (clients.length > 0) {
      const client = clients[0];
      if (client.password !== cleanPass) return NextResponse.json({ error: 'Usuário ou senha incorretos.', code: 'INVALID_CREDENTIALS' }, { status: 401 });
      if (client.isActive !== true) return NextResponse.json({ error: 'Esta conta está suspensa pelo administrador.', code: 'CLIENT_DISABLED' }, { status: 403 });
      const clientExpiry = client.expiresAt == null ? null : new Date(client.expiresAt).getTime();
      if (clientExpiry !== null && (!Number.isFinite(clientExpiry) || clientExpiry < Date.now())) {
        return NextResponse.json({ error: 'A assinatura desta conta expirou.', code: 'CLIENT_EXPIRED' }, { status: 403 });
      }
      if (!(await areResellerClientsActive(client.resellerId))) {
        return NextResponse.json({ error: 'O acesso dos clientes deste revendedor foi suspenso. Contate o administrador.', code: 'RESELLER_SUSPENDED' }, { status: 403 });
      }
      return NextResponse.json({
        xtreamUrl: client.xtreamUrl,
        expiresAt: client.expiresAt ?? null,
      });
    }

    // 2. Procura na tabela Device
    const devices = await sql`
      SELECT * FROM "Device"
      WHERE "username" = ${cleanUser}
      LIMIT 1
    `;

    if (devices.length > 0) {
      const device = devices[0];
      if (device.password !== cleanPass) return NextResponse.json({ error: 'Usuário ou senha incorretos.', code: 'INVALID_CREDENTIALS' }, { status: 401 });
      if (device.isActive !== true) return NextResponse.json({ error: 'Dispositivo bloqueado pelo administrador.', code: 'DEVICE_DISABLED' }, { status: 403 });
      const deviceExpiry = device.expiresAt == null ? null : new Date(device.expiresAt).getTime();
      if (deviceExpiry !== null && (!Number.isFinite(deviceExpiry) || deviceExpiry < Date.now())) {
        return NextResponse.json({ error: 'A assinatura deste dispositivo expirou.', code: 'DEVICE_EXPIRED' }, { status: 403 });
      }
      if (!(await areResellerClientsActive(device.resellerId))) {
        return NextResponse.json({ error: 'O acesso dos clientes deste revendedor foi suspenso. Contate o administrador.', code: 'RESELLER_SUSPENDED' }, { status: 403 });
      }
      if (!device.xtreamUrl) return NextResponse.json({ error: 'Este dispositivo ainda não possui uma lista configurada.', code: 'DEVICE_NOT_CONFIGURED' }, { status: 403 });
      return NextResponse.json({
        xtreamUrl: device.xtreamUrl,
        expiresAt: device.expiresAt ?? null,
      });
    }

    // 3. Não encontrado pelo admin — tenta todos os servidores configurados nas Settings
    const settings = await sql`SELECT "xtreamUrl", "backupUrls" FROM "AppSettings" LIMIT 1`;
    if (settings.length === 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Coleta: servidor principal + backups (separados por vírgula)
    const mainUrl: string = (settings[0].xtreamUrl || '').trim();
    const backupRaw: string = (settings[0].backupUrls || '').trim();
    const backupList: string[] = backupRaw
      .split(',')
      .map((u: string) => u.trim())
      .filter((u: string) => u.length > 0 && u !== mainUrl);

    const candidates: string[] = [mainUrl, ...backupList].filter(
      (u: string) => u.startsWith('http')
    );

    if (candidates.length === 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 4. Testa cada servidor em sequência com credenciais do usuário
    for (const serverUrl of candidates) {
      try {
        const testUrl = `${serverUrl}/player_api.php?username=${encodeURIComponent(cleanUser)}&password=${encodeURIComponent(cleanPass)}`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);

        const res = await fetch(testUrl, { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) continue;

        const data = await res.json().catch(() => null);
        if (!data || !data.user_info || data.user_info.auth === 0) continue;

        // Servidor válido encontrado! Extrai data de expiração do Xtream
        let expiresAt: string | null = null;
        const expRaw = data.user_info?.exp_date;
        if (expRaw) {
          const expSecs = parseInt(String(expRaw), 10);
          if (!isNaN(expSecs) && expSecs > 0) {
            expiresAt = new Date(expSecs * 1000).toISOString();
          }
        }

        // 5. Salva o acesso automaticamente para o próximo login
        const existing = await sql`SELECT id FROM "Client" WHERE "username" = ${cleanUser} LIMIT 1`;
        if (existing.length > 0) {
          await sql`
            UPDATE "Client"
            SET "password" = ${cleanPass},
                "xtreamUrl" = ${serverUrl},
                "expiresAt" = ${expiresAt ? new Date(expiresAt) : null},
                "updatedAt" = NOW()
            WHERE "username" = ${cleanUser}
          `;
        } else {
          const newId = 'auto_' + Math.random().toString(36).slice(2, 14);
          await sql`
            INSERT INTO "Client" ("id", "username", "password", "xtreamUrl", "isActive", "expiresAt", "updatedAt")
            VALUES (${newId}, ${cleanUser}, ${cleanPass}, ${serverUrl}, true, ${expiresAt ? new Date(expiresAt) : null}, NOW())
          `;
        }

        return NextResponse.json({
          xtreamUrl: serverUrl,
          expiresAt,
        });
      } catch {
        // Tenta próximo servidor
        continue;
      }
    }

    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  } catch (error: unknown) {
    console.error('Error in /api/auth/app:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
