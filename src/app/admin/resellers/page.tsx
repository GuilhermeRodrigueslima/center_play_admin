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

const money = (value: number | string | null) =>
  value === null || value === undefined || value === ''
    ? 'Não definido'
    : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const date = (value: string | null) =>
  value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Sem vencimento definido';

export default function ResellersPage() {
  const [items, setItems] = useState<Reseller[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trust' | 'expired' | 'suspended'>('all');

  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  // Modal Criar
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({ username: '', password: '', name: '', notes: '', monthlyPrice: '' });

  // Modal Editar
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingItem, setEditingItem] = useState<Reseller | null>(null);
  const [editForm, setEditForm] = useState({ name: '', password: '', notes: '', monthlyPrice: '' });

  const showToast = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 4000);
  };

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/resellers', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Não foi possível carregar os revendedores.');
        return;
      }
      const rows = Array.isArray(data.items) ? (data.items as Reseller[]) : [];
      setItems(rows);
      const serverTime = Date.parse(data.serverNow);
      setCurrentTime(Number.isFinite(serverTime) ? serverTime : Date.now());
    } catch {
      showToast('Falha de conexão ao carregar os revendedores.');
    } finally {
      setLoading(false);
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/resellers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...createForm, monthlyPrice: Number(createForm.monthlyPrice) }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Erro ao criar revendedor');
        return;
      }
      setCreateForm({ username: '', password: '', name: '', notes: '', monthlyPrice: '' });
      setShowCreateModal(false);
      showToast('Revendedor criado com sucesso! O primeiro ciclo vence em 30 dias.');
      await load();
    } catch {
      showToast('Falha de conexão ao criar o revendedor.');
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setBusyId(editingItem.id);
    try {
      const payload: Record<string, unknown> = {
        name: editForm.name,
        notes: editForm.notes,
        monthlyPrice: Number(editForm.monthlyPrice),
      };
      if (editForm.password.trim().length >= 6) {
        payload.password = editForm.password.trim();
      }
      const res = await fetch(`/api/resellers/${editingItem.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Não foi possível atualizar dados.');
        return;
      }
      setShowEditModal(false);
      setEditingItem(null);
      showToast('Dados do revendedor atualizados com sucesso!');
      await load();
    } catch {
      showToast('Falha ao salvar alterações.');
    } finally {
      setBusyId(null);
    }
  };

  const update = async (item: Reseller, body: Record<string, unknown>, success: string) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/resellers/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Não foi possível atualizar.');
        return;
      }
      showToast(success);
      await load();
    } catch {
      showToast('Falha de conexão ao atualizar o revendedor.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: Reseller) => {
    const confirmName = item.name || item.username;
    if (!window.confirm(`Tem certeza que deseja EXCLUIR o revendedor ${confirmName}? Os clientes e aparelhos serão desvinculados dele.`)) {
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/resellers/${item.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Erro ao excluir revendedor');
        return;
      }
      showToast('Revendedor excluído com sucesso.');
      await load();
    } catch {
      showToast('Erro ao comunicar com o servidor.');
    } finally {
      setBusyId(null);
    }
  };

  const trustAvailable = (item: Reseller) => {
    if (!item.isActive || !item.subscriptionExpiresAt || !currentTime) return false;
    const due = new Date(item.subscriptionExpiresAt).getTime();
    return currentTime >= due && currentTime <= due + 3 * 24 * 60 * 60 * 1000;
  };

  const copyWhatsAppNotice = (item: Reseller) => {
    const exp = date(item.subscriptionExpiresAt);
    const price = money(item.monthlyPrice);
    const msg =
      `💼 *PAINEL CENTER PLAY - AVISO DE ASSINATURA*\n\n` +
      `Olá, *${item.name || item.username}*!\n\n` +
      `📋 *Sua Conta de Revendedor:*\n` +
      `👤 *Usuário:* ${item.username}\n` +
      `💰 *Mensalidade:* ${price}\n` +
      `📅 *Vencimento:* ${exp}\n\n` +
      `⚡ *Status:* ${item.isActive ? 'Ativo' : 'Suspenso'}\n\n` +
      `Para manter seu painel e os acessos de seus clientes ativos sem interrupções, realize o acerto até a data prevista.\n\n` +
      `Atenciosamente,\n*Administração Center Play* 🚀`;
    navigator.clipboard.writeText(msg);
    showToast('Mensagem de cobrança copiada para a área de transferência!');
  };

  const renewPaid = (item: Reseller) => {
    const amount = money(item.monthlyPrice);
    if (window.confirm(`Confirma que recebeu ${amount} de ${item.name || item.username} e deseja registrar o pagamento e renovar por mais 30 dias?`)) {
      void update(item, { action: 'renew-paid' }, 'Pagamento registrado e ciclo renovado por 30 dias.');
    }
  };

  const renewInTrust = (item: Reseller) => {
    if (window.confirm(`Conceder a ${item.name || item.username} mais 30 dias em confiança, sem registrar pagamento? Esta opção só é válida até três dias após o vencimento.`)) {
      void update(item, { action: 'renew-trust' }, 'Liberação em confiança concedida por mais 30 dias.');
    }
  };

  // Filtragem
  const filtered = items.filter((item) => {
    const now = currentTime || Date.now();
    const isExpired = Boolean(item.subscriptionExpiresAt && new Date(item.subscriptionExpiresAt).getTime() <= now);
    const inTrust = trustAvailable(item);

    if (statusFilter === 'active' && (!item.isActive || isExpired)) return false;
    if (statusFilter === 'trust' && !inTrust) return false;
    if (statusFilter === 'expired' && !isExpired) return false;
    if (statusFilter === 'suspended' && item.isActive) return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = item.name?.toLowerCase().includes(q);
      const matchUser = item.username.toLowerCase().includes(q);
      const matchNotes = item.notes?.toLowerCase().includes(q);
      if (!matchName && !matchUser && !matchNotes) return false;
    }

    return true;
  });

  // Métricas
  const totalResellers = items.length;
  const activeResellers = items.filter((i) => i.isActive && (!i.subscriptionExpiresAt || new Date(i.subscriptionExpiresAt).getTime() > (currentTime || Date.now()))).length;
  const trustResellers = items.filter(trustAvailable).length;
  const expiredResellers = items.filter((i) => i.subscriptionExpiresAt && new Date(i.subscriptionExpiresAt).getTime() <= (currentTime || Date.now())).length;
  const totalMonthlyRevenue = items
    .filter((i) => i.isActive && i.monthlyPrice != null)
    .reduce((acc, curr) => acc + Number(curr.monthlyPrice || 0), 0);

  return (
    <div className="max-w-6xl w-full pb-10">
      {/* Toast Notificação */}
      {message && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#a855f7] text-white px-5 py-3 rounded-xl font-bold shadow-2xl shadow-purple-900/60 flex items-center gap-2">
          <span>✨</span> {message}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-white flex items-center gap-2">
            <span>🤝</span> Gestão de Revendedores
          </h1>
          <p className="text-gray-400 text-xs md:text-sm mt-1">
            Controle financeiro, mensalidades, cobrança automatizada e liberação em confiança com tolerância de 3 dias.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-[#a855f7] hover:bg-[#9333ea] text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-lg shadow-purple-900/40 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>➕</span> Novo Revendedor
        </button>
      </div>

      {/* Cards de Métricas Financeiras / Operacionais */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 mb-6">
        <div className="bg-[#14121a] border border-[#2d1c42] rounded-2xl p-4 shadow-md">
          <div className="text-gray-400 text-xs font-semibold">Total de Revendas</div>
          <div className="text-2xl font-black text-purple-400 mt-1">{loading ? '...' : totalResellers}</div>
        </div>
        <div className="bg-[#14121a] border border-[#2d1c42] rounded-2xl p-4 shadow-md">
          <div className="text-gray-400 text-xs font-semibold">Adimplentes / Ativos</div>
          <div className="text-2xl font-black text-emerald-400 mt-1">{loading ? '...' : activeResellers}</div>
        </div>
        <div className="bg-[#14121a] border border-[#2d1c42] rounded-2xl p-4 shadow-md">
          <div className="text-gray-400 text-xs font-semibold">Em Tolerância (3d)</div>
          <div className="text-2xl font-black text-amber-400 mt-1">{loading ? '...' : trustResellers}</div>
        </div>
        <div className="bg-[#14121a] border border-[#2d1c42] rounded-2xl p-4 shadow-md">
          <div className="text-gray-400 text-xs font-semibold">Vencidos / Bloqueados</div>
          <div className="text-2xl font-black text-red-400 mt-1">{loading ? '...' : expiredResellers}</div>
        </div>
        <div className="bg-[#14121a] border border-[#2d1c42] rounded-2xl p-4 shadow-md col-span-2 sm:col-span-1">
          <div className="text-gray-400 text-xs font-semibold">Receita Prevista / Mês</div>
          <div className="text-xl md:text-2xl font-black text-emerald-300 mt-1">
            {loading ? '...' : totalMonthlyRevenue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
          </div>
        </div>
      </div>

      {/* Busca e Filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
        <input
          type="text"
          placeholder="🔍 Buscar revendedor por nome, usuário ou observação..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full md:max-w-md px-4 py-3 bg-[#15121c] border border-[#2d1d40] rounded-xl text-white text-sm focus:outline-none focus:border-[#a855f7] transition-colors"
        />
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'all'
                ? 'bg-[#a855f7] text-white shadow-md shadow-purple-900/30'
                : 'bg-[#181522] border border-[#302144] text-gray-400 hover:text-white'
            }`}
          >
            Todos ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'active'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30'
                : 'bg-[#181522] border border-[#302144] text-gray-400 hover:text-white'
            }`}
          >
            Ativos ({activeResellers})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('trust')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'trust'
                ? 'bg-amber-600 text-white shadow-md shadow-amber-900/30'
                : 'bg-[#181522] border border-[#302144] text-gray-400 hover:text-white'
            }`}
          >
            Tolerância ({trustResellers})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('expired')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'expired'
                ? 'bg-red-600 text-white shadow-md shadow-red-900/30'
                : 'bg-[#181522] border border-[#302144] text-gray-400 hover:text-white'
            }`}
          >
            Vencidos ({expiredResellers})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('suspended')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'suspended'
                ? 'bg-zinc-700 text-white shadow-md'
                : 'bg-[#181522] border border-[#302144] text-gray-400 hover:text-white'
            }`}
          >
            Suspensos ({items.filter((i) => !i.isActive).length})
          </button>
        </div>
      </div>

      {/* Lista de Revendedores em Cards Modernos */}
      {loading ? (
        <div className="p-12 text-center text-gray-500 bg-[#14121a] border border-[#2d1c42] rounded-2xl">
          Carregando revendedores cadastrados...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center text-gray-400 bg-[#14121a] border border-[#2d1c42] rounded-2xl">
          Nenhum revendedor encontrado com os critérios selecionados.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const now = currentTime || Date.now();
            const expired = Boolean(
              item.subscriptionExpiresAt && new Date(item.subscriptionExpiresAt).getTime() <= now
            );
            const inTrustWindow = trustAvailable(item);
            const daysSinceDue =
              item.subscriptionExpiresAt
                ? Math.floor((now - new Date(item.subscriptionExpiresAt).getTime()) / 86400000)
                : 0;

            const daysLeft =
              item.subscriptionExpiresAt && !expired
                ? Math.ceil((new Date(item.subscriptionExpiresAt).getTime() - now) / 86400000)
                : 0;

            return (
              <div
                key={item.id}
                className="bg-[#14121a] border border-[#2d1c42] hover:border-[#a855f7]/50 rounded-2xl p-5 space-y-4 shadow-lg transition-all"
              >
                {/* Topo do Card */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#a855f7] to-[#6b21a8] flex items-center justify-center font-black text-white text-lg shadow-md shadow-purple-900/30">
                      {(item.name || item.username).charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold text-white text-base">{item.name || item.username}</div>
                      <div className="text-xs text-gray-400 font-mono">@{item.username}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Badge de Status */}
                    {!item.isActive ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-950/80 text-red-400 border border-red-800">
                        ⛔ Suspenso
                      </span>
                    ) : inTrustWindow ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-950/80 text-amber-400 border border-amber-800 animate-pulse">
                        🟡 Tolerância ({3 - daysSinceDue}d restantes)
                      </span>
                    ) : expired ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-950/80 text-red-400 border border-red-800">
                        🔴 Vencido há {daysSinceDue}d
                      </span>
                    ) : item.subscriptionExpiresAt ? (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800">
                        🟢 Vence em {daysLeft}d
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-sky-950/80 text-sky-400 border border-sky-800">
                        ⚪ Sem Vencimento
                      </span>
                    )}
                  </div>
                </div>

                {/* Bloco de Informações Financeiras */}
                <div className="grid grid-cols-2 gap-2 text-xs bg-[#0f0d14] rounded-xl p-3 border border-[#251738]">
                  <div>
                    <span className="text-gray-400 block mb-0.5">Mensalidade:</span>
                    <strong className="text-white text-sm font-black">{money(item.monthlyPrice)}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block mb-0.5">Vencimento:</span>
                    <strong className={expired ? 'text-red-400 font-bold' : 'text-gray-200'}>
                      {date(item.subscriptionExpiresAt)}
                    </strong>
                  </div>
                  <div className="col-span-2 pt-1 border-t border-[#1f1530] text-[11px] text-gray-400 flex flex-wrap justify-between gap-1">
                    <span>
                      Último Pagamento:{' '}
                      <strong className="text-gray-300">
                        {item.lastPaymentAt ? `${date(item.lastPaymentAt)} (${money(item.lastPaymentAmount)})` : 'Nenhum'}
                      </strong>
                    </span>
                    <span>
                      Tipo:{' '}
                      <strong className="text-purple-300">
                        {item.lastRenewalType === 'paid'
                          ? 'Pagamento'
                          : item.lastRenewalType === 'trust'
                          ? 'Confiança'
                          : item.lastRenewalType === 'initial'
                          ? 'Inicial'
                          : 'Pendente'}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Observações se houver */}
                {item.notes && (
                  <div className="text-xs text-gray-400 italic bg-[#171320] px-3 py-1.5 rounded-lg border border-[#2a1c3d]">
                    "{item.notes}"
                  </div>
                )}

                {/* Ações Rápidas */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    onClick={() => copyWhatsAppNotice(item)}
                    className="bg-emerald-950/60 hover:bg-emerald-900 text-emerald-400 border border-emerald-800 font-bold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Copiar texto de cobrança para WhatsApp"
                  >
                    📱 Cobrar no Zap
                  </button>

                  {!item.subscriptionExpiresAt ? (
                    <button
                      onClick={() =>
                        update(item, { action: 'start-cycle' }, 'Cobrança iniciada: vencimento em 30 dias.')
                      }
                      disabled={busyId === item.id || item.monthlyPrice == null || !item.isActive}
                      className="bg-sky-900/60 hover:bg-sky-800 text-sky-200 border border-sky-700 font-bold py-1.5 px-3 rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-40"
                    >
                      🚀 Iniciar Cobrança (+30d)
                    </button>
                  ) : (
                    <button
                      onClick={() => renewPaid(item)}
                      disabled={busyId === item.id || item.monthlyPrice == null || !item.isActive}
                      className="bg-emerald-900/70 hover:bg-emerald-800 text-emerald-200 border border-emerald-600 font-bold py-1.5 px-3 rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-40"
                    >
                      💳 Pagou (+30d)
                    </button>
                  )}

                  {inTrustWindow && (
                    <button
                      onClick={() => renewInTrust(item)}
                      disabled={busyId === item.id || item.monthlyPrice == null}
                      className="bg-amber-900/70 hover:bg-amber-800 text-amber-200 border border-amber-600 font-bold py-1.5 px-3 rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-40"
                      title="Conceder +30 dias em confiança"
                    >
                      🤝 Confiança (+30d)
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setEditingItem(item);
                      setEditForm({
                        name: item.name || '',
                        password: '',
                        notes: item.notes || '',
                        monthlyPrice: item.monthlyPrice != null ? String(item.monthlyPrice) : '',
                      });
                      setShowEditModal(true);
                    }}
                    className="bg-[#241a33] hover:bg-[#35254d] text-purple-200 border border-purple-800/60 font-bold py-1.5 px-3 rounded-lg text-xs transition-colors cursor-pointer"
                  >
                    ✏️ Editar / Senha
                  </button>

                  <button
                    onClick={() =>
                      update(
                        item,
                        { isActive: !item.isActive },
                        item.isActive ? 'Revendedor suspenso.' : 'Revendedor reativado.'
                      )
                    }
                    disabled={busyId === item.id}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      item.isActive
                        ? 'bg-zinc-900 hover:bg-red-950/60 text-zinc-400 hover:text-red-400 border-zinc-800'
                        : 'bg-emerald-950 text-emerald-300 border-emerald-700'
                    }`}
                  >
                    {item.isActive ? 'Suspender' : 'Reativar'}
                  </button>

                  <button
                    onClick={() => handleDelete(item)}
                    disabled={busyId === item.id}
                    className="bg-red-950/40 hover:bg-red-900/60 text-red-400 border border-red-900/60 py-1.5 px-2.5 rounded-lg text-xs transition-colors cursor-pointer ml-auto"
                    title="Excluir revendedor"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar Revendedor */}
      {showCreateModal && (
        <div
          onClick={() => setShowCreateModal(false)}
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#14121a] border border-[#3b2358] rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#2d1c42]">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <span>➕</span> Cadastrar Novo Revendedor
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-gray-400 hover:text-white text-xl font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Usuário de Login *</label>
                <input
                  required
                  minLength={3}
                  placeholder="ex: revenda_central"
                  value={createForm.username}
                  onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Senha Inicial *</label>
                <input
                  required
                  minLength={6}
                  type="password"
                  placeholder="Mínimo 6 dígitos"
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Nome Completo ou Empresa</label>
                <input
                  placeholder="ex: Carlos Silva"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Mensalidade Cobrada (R$) *</label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Ex: 99.90"
                  value={createForm.monthlyPrice}
                  onChange={(e) => setCreateForm({ ...createForm, monthlyPrice: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
                <span className="text-[11px] text-gray-400 mt-1 block">
                  O primeiro ciclo de 30 dias começará automaticamente na criação.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Observações (opcional)</label>
                <textarea
                  rows={2}
                  placeholder="WhatsApp, plano acordado, etc."
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#241a33] text-gray-300 font-bold text-sm hover:bg-[#312344]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#a855f7] hover:bg-[#9333ea] text-white font-bold text-sm shadow-lg shadow-purple-900/40"
                >
                  Criar Revendedor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Revendedor */}
      {showEditModal && editingItem && (
        <div
          onClick={() => setShowEditModal(false)}
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#14121a] border border-[#3b2358] rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#2d1c42]">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <span>✏️</span> Editar Revendedor
                </h2>
                <span className="text-xs text-gray-400">Usuário: @{editingItem.username}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-gray-400 hover:text-white text-xl font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Nome / Empresa</label>
                <input
                  placeholder="Nome do revendedor"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Mensalidade (R$)</label>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Ex: 99.90"
                  value={editForm.monthlyPrice}
                  onChange={(e) => setEditForm({ ...editForm, monthlyPrice: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Redefinir Senha de Acesso</label>
                <input
                  type="password"
                  minLength={6}
                  placeholder="Deixe em branco para manter a atual"
                  value={editForm.password}
                  onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
                <span className="text-[11px] text-gray-400 mt-1 block">
                  Informe somente se desejar alterar a senha do revendedor.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Observações</label>
                <textarea
                  rows={2}
                  placeholder="Observações administrativas..."
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full p-3 rounded-xl bg-[#0d0a12] border border-[#332247] text-white text-sm focus:outline-none focus:border-[#a855f7]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[#241a33] text-gray-300 font-bold text-sm hover:bg-[#312344]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyId === editingItem.id}
                  className="px-5 py-2.5 rounded-xl bg-[#a855f7] hover:bg-[#9333ea] text-white font-bold text-sm shadow-lg shadow-purple-900/40 disabled:opacity-50"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
