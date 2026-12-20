/**
 * Helpers centralizados de validade/vencimento no fuso horário de Brasília (UTC-3).
 * Evita que datas sem horário ("2026-12-20") ou datetime-local sem offset ("2026-12-20T22:00")
 * sejam interpretadas como UTC 00:00 e bloqueiem o cliente no próprio dia do vencimento.
 */

const BR_OFFSET = '-03:00';

export function parseExpiryInputToIso(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // Caso 1: apenas data ("YYYY-MM-DD") -> válido até o fim do dia em Brasília (23:59:59-03:00)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T23:59:59.999${BR_OFFSET}`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // Caso 2: datetime-local sem fuso ("YYYY-MM-DDTHH:mm" ou com segundos) -> interpreta no horário de Brasília
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    const withSeconds = s.length === 16 ? `${s}:00` : s;
    const d = new Date(`${withSeconds}${BR_OFFSET}`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  // Caso 3: ISO completo com Z ou offset explícito
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function getEffectiveExpiryMs(value: string | Date | null | undefined): number | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return Number.NaN;

  // Compatibilidade com registros antigos salvos apenas como data (meia-noite UTC exata 00:00:00.000Z):
  // considera válido até 23:59:59.999 no horário de Brasília do mesmo dia.
  if (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  ) {
    const ymd = d.toISOString().slice(0, 10);
    return new Date(`${ymd}T23:59:59.999${BR_OFFSET}`).getTime();
  }

  return d.getTime();
}

export function isExpiredTimestamp(value: string | Date | null | undefined, nowMs = Date.now()): boolean {
  const expiryMs = getEffectiveExpiryMs(value);
  if (expiryMs === null) return false;
  return !Number.isFinite(expiryMs) || expiryMs < nowMs;
}
