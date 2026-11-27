'use client';

import { useCallback, useEffect, useState } from 'react';

interface Reseller {
  id: string;
  username: string;
  name: string | null;
  isActive: boolean;
  notes: string | null;
  monthlyPrice: number | string | null;
  subscriptionExpiresAt: string | null;
  lastRenewalAt: string | null;
  lastPaymentAt: string | null;
  lastPaymentAmount: number | string | null;
  lastRenewalType: string | null;
  createdAt: string;
}

const inputClass = 'w-full p-3 rounded-lg bg-[#0d0d0d] border border-[#333] text-white';
const money = (value: number | string | null) => value === null ? 'Não definido' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('pt-BR') : 'Sem vencimento definido';

export default function ResellersPage() {
  const [items, setItems] = useState<Reseller[]>([]);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ username: '', password: '', name: '', notes: '', monthlyPrice: '' });
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/resellers', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || 'Não foi possível carregar os revendedores.');
        return;
      }
      const rows = Array.isArray(data.items) ? data.items as Reseller[] : [];
      setItems(rows);
      setPriceDrafts(Object.fromEntries(rows.map(item => [item.id, item.monthlyPrice == null ? '' : String(item.monthlyPrice)])));
      const serverTime = Date.parse(data.serverNow);
      setCurrentTime(Number.isFinite(serverTime) ? serverTime : Date.now());
    } catch {
      setMessage('Falha de conexão ao carregar os revendedores.');
    }
  }, []);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => { void load(); }, 0);
    const clockTimer = window.setInterval(() => setCurrentTime(Date.now()), 30_000);
    return () => {
      window.clearTimeout(loadTimer);
      window.clearInterval(clockTimer);
    };
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      const res = await fetch('/api/resellers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, monthlyPrice: Number(form.monthlyPrice) }) });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error || 'Erro ao criar'); return; }
      setForm({ username: '', password: '', name: '', notes: '', monthlyPrice: '' });
      setMessage('Revendedor criado. O primeiro ciclo vence em 30 dias.');
      await load();
    } catch {
      setMessage('Falha de conexão ao criar o revendedor.');
    }
  };

  const update = async (item: Reseller, body: Record<string, unknown>, success: string) => {
    setBusyId(item.id);
    setMessage('');
    try {
      const res = await fetch(`/api/resellers/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error || 'Não foi possível atualizar.'); return; }
      setMessage(success);
      await load();
    } catch {
      setMessage('Falha de conexão ao atualizar o revendedor.');
    } finally {
      setBusyId(null);
    }
  };

  const trustAvailable = (item: Reseller) => {
    if (!item.isActive || !item.subscriptionExpiresAt || !currentTime) return false;
    const due = new Date(item.subscriptionExpiresAt).getTime();
    return currentTime >= due && currentTime <= due + 3 * 24 * 60 * 60 * 1000;
  };

  const renewPaid = (item: Reseller) => {
    const amount = money(item.monthlyPrice);
    if (window.confirm(`Confirma que recebeu ${amount} de ${item.name || item.username} e deseja registrar o pagamento e renovar por mais 30 dias?`)) {
      void update(item, { action: 'renew-paid' }, 'Pagamento registrado e ciclo renovado por 30 dias.');
    }
  };

  const renewInTrust = (item: Reseller) => {
    if (window.confirm(`Conceder ${item.name || item.username} mais 30 dias em confiança, sem registrar pagamento? Esta opção só é válida até três dias após o vencimento.`)) {
      void update(item, { action: 'renew-trust' }, 'Liberação em confiança concedida por mais 30 dias; nenhum pagamento foi registrado.');
    }
  };

  return (
    <div className="max-w-6xl w-full">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-black">Revendedores</h1>
        <p className="text-gray-400 text-sm mt-1">Somente o Master administra valores, pagamentos e liberações. O painel do revendedor bloqueia no vencimento; os clientes têm tolerância de três dias.</p>
      </div>
      {message && <div className="mb-4 p-3 rounded-xl bg-purple-950/50 border border-purple-800 text-sm text-purple-200">{message}</div>}
      <div className="grid lg:grid-cols-[minmax(0,360px)_1fr] gap-5">
        <form onSubmit={create} className="bg-[#141414] border border-[#2d124d] rounded-2xl p-5 space-y-3 h-fit">
          <h2 className="font-bold text-white">Novo revendedor</h2>
          <input required minLength={3} placeholder="Usuário" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} className={inputClass} />
          <input required minLength={6} type="password" placeholder="Senha inicial" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} className={inputClass} />
          <input placeholder="Nome/empresa" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} />
          <label className="block text-xs text-gray-300">Mensalidade (R$)
            <input required type="number" min="0" step="0.01" placeholder="Ex.: 99,90" value={form.monthlyPrice} onChange={e => setForm({ ...form, monthlyPrice: e.target.value })} className={`${inputClass} mt-1`} />
          </label>
          <textarea placeholder="Observações" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          <p className="text-xs text-gray-500">O primeiro vencimento será 30 dias após a criação.</p>
          <button className="w-full py-3 rounded-lg bg-[#a855f7] font-bold">Criar revendedor</button>
        </form>
        <div className="space-y-3">
          {items.map(item => {
            const expired = Boolean(currentTime && item.subscriptionExpiresAt && new Date(item.subscriptionExpiresAt).getTime() <= currentTime);
            const inTrustWindow = trustAvailable(item);
            const daysSinceDue = currentTime && item.subscriptionExpiresAt ? Math.floor((currentTime - new Date(item.subscriptionExpiresAt).getTime()) / 86400000) : 0;
            const lastRenewalLabel = item.lastRenewalType === 'trust' ? 'Última renovação: em confiança (não paga)' : item.lastRenewalType === 'paid' ? 'Última renovação: pagamento registrado' : item.lastRenewalType === 'initial' ? 'Ciclo inicial' : null;
            return (
              <div key={item.id} className="bg-[#141414] border border-[#222] rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-white">{item.name || item.username}</div>
                    <div className="text-sm text-gray-400">Usuário: {item.username}</div>
                    <div className="text-xs text-gray-500">Criado em {new Date(item.createdAt).toLocaleDateString('pt-BR')}</div>
                  </div>
                  <button onClick={() => update(item, { isActive: !item.isActive }, item.isActive ? 'Revendedor suspenso.' : 'Revendedor reativado.')} disabled={busyId === item.id} className={`px-4 py-2 rounded-lg text-sm font-bold disabled:opacity-50 ${item.isActive ? 'bg-emerald-900 text-emerald-300' : 'bg-red-900 text-red-300'}`}>
                    {item.isActive ? 'Ativo — suspender' : 'Suspenso — reativar'}
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-black/30 p-3"><span className="text-gray-400">Vencimento: </span><strong className={expired ? 'text-red-300' : 'text-white'}>{date(item.subscriptionExpiresAt)}</strong>{!item.subscriptionExpiresAt && <div className="text-xs text-amber-300 mt-1">Conta antiga: sem vencimento atribuído, continua ativa até o Master iniciar o ciclo.</div>}</div>
                  <div className="rounded-lg bg-black/30 p-3"><span className="text-gray-400">Mensalidade: </span><strong className="text-white">{money(item.monthlyPrice)}</strong><div className="text-xs text-gray-500 mt-1">Último pagamento: {item.lastPaymentAt ? `${date(item.lastPaymentAt)} — ${money(item.lastPaymentAmount)}` : 'Nenhum registrado'}</div>{lastRenewalLabel && <div className="text-xs text-gray-500 mt-1">{lastRenewalLabel}</div>}</div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input aria-label={`Mensalidade de ${item.username}`} type="number" min="0" step="0.01" placeholder="Definir valor mensal (R$)" value={priceDrafts[item.id] ?? ''} onChange={e => setPriceDrafts({ ...priceDrafts, [item.id]: e.target.value })} className={`${inputClass} sm:max-w-56`} />
                  <button onClick={() => update(item, { monthlyPrice: Number(priceDrafts[item.id]) }, 'Valor mensal salvo.')} disabled={busyId === item.id || priceDrafts[item.id] === ''} className="px-4 py-2 rounded-lg bg-[#2b1b3c] text-purple-200 font-bold text-sm disabled:opacity-50">Salvar valor</button>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#29202f] pt-3">
                  {!item.subscriptionExpiresAt && <button onClick={() => update(item, { action: 'start-cycle' }, 'Cobrança iniciada: novo vencimento em 30 dias.')} disabled={busyId === item.id || item.monthlyPrice == null || !item.isActive} className="px-3 py-2 rounded-lg bg-sky-900/70 text-sky-200 text-xs font-bold disabled:opacity-40">Iniciar cobrança (+30 dias)</button>}
                  <button onClick={() => renewPaid(item)} disabled={busyId === item.id || item.monthlyPrice == null || !item.isActive} className="px-3 py-2 rounded-lg bg-emerald-900/70 text-emerald-200 text-xs font-bold disabled:opacity-40">Registrar pagamento e renovar (+30 dias)</button>
                  {inTrustWindow && <button onClick={() => renewInTrust(item)} disabled={busyId === item.id || item.monthlyPrice == null} className="px-3 py-2 rounded-lg bg-amber-900/70 text-amber-200 text-xs font-bold disabled:opacity-40">Renovar em confiança (+30 dias)</button>}
                  {expired && !inTrustWindow && <span className="self-center text-xs text-red-300">Janela de confiança encerrada após {daysSinceDue} dia(s); registre o pagamento para renovar.</span>}
                </div>
              </div>
            );
          })}
          {items.length === 0 && <div className="p-8 text-gray-500 bg-[#141414] rounded-2xl">Nenhum revendedor criado.</div>}
        </div>
      </div>
    </div>
  );
}
