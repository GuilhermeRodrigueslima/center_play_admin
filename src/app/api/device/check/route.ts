import { NextResponse } from 'next/server';
import { authenticateOrRegisterDevice, type DeviceRecord } from '@/lib/device-auth';
import { areResellerClientsActive } from '@/lib/reseller-schema';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { macAddress, deviceKey, legacyDeviceKey } = body as {
      macAddress: string;
      deviceKey: string;
      legacyDeviceKey?: string;
    };

    const device: DeviceRecord | null = await authenticateOrRegisterDevice({ macAddress, deviceKey, legacyDeviceKey });
    if (!device) {
      return NextResponse.json({ error: 'Invalid device credentials' }, { status: 401 });
    }

    if (!device.isActive) {
      return NextResponse.json({
        activated: false,
        macAddress: device.macAddress,
        error: 'Dispositivo bloqueado pelo administrador.',
        code: 'DEVICE_DISABLED',
      }, { status: 403 });
    }

    if (!(await areResellerClientsActive(device.resellerId))) {
      return NextResponse.json({
        activated: false,
        error: 'O acesso do revendedor está suspenso. Contate o administrador.',
        code: 'RESELLER_SUSPENDED',
      }, { status: 403 });
    }

    const expiry = device.expiresAt == null ? null : new Date(device.expiresAt).getTime();
    if (expiry !== null && (!Number.isFinite(expiry) || expiry < Date.now())) {
      return NextResponse.json({
        activated: false,
        macAddress: device.macAddress,
        error: 'Assinatura expirada. Contate o suporte para renovar.',
        code: 'DEVICE_EXPIRED',
      }, { status: 403 });
    }

    const hasCredentials = Boolean(device.xtreamUrl && device.username && device.password);

    return NextResponse.json({
      activated: hasCredentials,
      macAddress: device.macAddress,
      deviceKey: device.deviceKey,
      xtreamUrl: device.xtreamUrl,
      username: device.username,
      password: device.password,
      name: device.name,
      expiresAt: device.expiresAt,
      statusMessage: hasCredentials ? 'Ativo' : 'Aguardando Lista',
    });
  } catch (error: unknown) {
    console.error('Error in /api/device/check:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Database error' }, { status: 500 });
  }
}
