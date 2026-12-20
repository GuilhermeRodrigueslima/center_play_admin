'use client';
import { useEffect, useState, useCallback, useRef } from 'react';

interface Client {
  id: string;
  username: string;
  password: string;
  name: string | null;
  xtreamUrl: string;
  isActive: boolean;
  expiresAt: string | null;
  notes: string | null;
  createdAt: string;
}

const EMPTY_FORM = {
  username: '', password: '', name: '', xtreamUrl: '', expiresAt: '', notes: '', isActive: true, macAddress: '', deviceKey: '',
};

function toDateTimeLocalInput(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Parser compatível com links M3U, HLS e SSIPTV
function parseM3uLink(rawUrl: string) {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://${trimmed}`);
    const hostUrl = `${parsed.protocol}//${parsed.host}`;

    // 1. M3U / HLS Completo: get.php?username=XXX&password=YYY...
    if (parsed.searchParams.has('username') && parsed.searchParams.has('password')) {
      return {
        xtreamUrl: hostUrl,
        username: parsed.searchParams.get('username') || '',
        password: parsed.searchParams.get('password') || '',
      };
    }

    // 2. M3U / HLS / SSIPTV Curto: /p/USERNAME/PASSWORD/m3u ou /hls ou /ssiptv
    const pMatch = parsed.pathname.match(/\/p\/([^\/]+)\/([^\/]+)/i);
    if (pMatch && pMatch[1] && pMatch[2]) {
      return {
        xtreamUrl: hostUrl,
        username: pMatch[1],
        password: pMatch[2],
      };
    }

    // 3. Streams diretos: /live/USERNAME/PASSWORD/123.m3u8
    const liveMatch = parsed.pathname.match(/\/(?:live|movie|series)\/([^\/]+)\/([^\/]+)/i);
    if (liveMatch && liveMatch[1] && liveMatch[2]) {
      return {
        xtreamUrl: hostUrl,
        username: liveMatch[1],
        password: liveMatch[2],
      };
    }
  } catch (e) {
    console.error('Error parsing M3U link:', e);
  }
  return null;
}

function Badge({ active, expired }: { active: boolean; expired?: boolean }) {
  if (expired) {
    return (
      <span style={{
        display: 'inline-block', padding: '3px 12px', borderRadius: '20px',
        fontSize: '0.75rem', fontWeight: 700,
        background: '#7f1d1d', color: '#f87171',
      }}>
        Vencido
      </span>
    );
  }
  return (
    <span style={{
      display: 'inline-block', padding: '3px 12px', borderRadius: '20px',
      fontSize: '0.75rem', fontWeight: 700,
      background: active ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
      color: active ? '#4ade80' : '#f87171',
      border: `1px solid ${active ? 'rgba(74, 222, 128, 0.3)' : 'rgba(248, 113, 113, 0.3)'}`,
    }}>
      {active ? '● Ativo' : '● Inativo'}
    </span>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px', background: '#161616',
  border: '1px solid #2e2e2e', borderRadius: '8px', color: '#fff',
  fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box',
};
const labelStyle: React.CSSProperties = { color: '#aaa', fontSize: '0.82rem', display: 'block', marginBottom: '5px' };
const btnPurple: React.CSSProperties = {
  background: '#a855f7', color: '#fff', border: 'none', borderRadius: '8px',
  padding: '10px 20px', fontWeight: 700, cursor: 'pointer', fontSize: '0.88rem',
  boxShadow: '0 4px 14px rgba(168, 85, 247, 0.3)',
};
const btnGray: React.CSSProperties = {
  background: '#1a1a1a', color: '#ccc', border: '1px solid #333', borderRadius: '8px',
  padding: '10px 20px', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem',
};

function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(4px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#121216', border: '1px solid #2e2e38', borderRadius: '16px', padding: '28px', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto' }}>
        {children}
      </div>
    </div>
  );
}

function ModalTitle({ children }: { children: React.ReactNode }) {
  return <h2 style={{ color: '#fff', fontSize: '1.25rem', fontWeight: 800, margin: '0 0 20px' }}>{children}</h2>;
}

function FormField({ label, value, onChange, type = 'text', placeholder = '' }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
}) {
  return (
    <div style={{ marginBottom: '14px' }}>
      <label style={labelStyle}>{label}</label>
      <input type={type} style={inputStyle} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [filtered, setFiltered] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired' | 'inactive'>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [editClient, setEditClient] = useState<Client | null>(null);

  const [m3uInput, setM3uInput] = useState('');
  const [m3uSuccess, setM3uSuccess] = useState(false);
  const [expiryLookupMessage, setExpiryLookupMessage] = useState('');
  const expiryLookupRequest = useRef(0);

  const [addForm, setAddForm] = useState({ ...EMPTY_FORM });
  const [editForm, setEditForm] = useState({ username: '', password: '', name: '', xtreamUrl: '', expiresAt: '', notes: '', isActive: true });
  const [bulkUrl, setBulkUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const now = new Date();

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const copyWhatsApp = (c: Client) => {
    const exp = c.expiresAt ? new Date(c.expiresAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Sem validade definida';
    const msg = `📺 *SUAS CREDENCIAIS CENTER PLAY!*\n\n` +
      `👤 *Cliente:* ${c.name || c.username}\n` +
      `🔗 *Servidor:* ${c.xtreamUrl}\n` +
      `👤 *Usuário:* ${c.username}\n` +
      `🔑 *Senha:* ${c.password}\n` +
      `📅 *Validade:* ${exp}\n\n` +
      `✨ *Como acessar:*\n` +
      `Abra o aplicativo Center Play e entre com Usuário e Senha acima.\n\n` +
      `Bom divertimento! 🍿🎬`;
    navigator.clipboard.writeText(msg);
    showToast('Dados copiados para o WhatsApp!');
  };

  const addHoursToExpiry = (hours: number, isEdit: boolean) => {
    const target = new Date(Date.now() + hours * 60 * 60 * 1000);
    const dateStr = toDateTimeLocalInput(target);
    if (isEdit) {
      setEditForm(prev => ({ ...prev, expiresAt: dateStr }));
    } else {
      setAddForm(prev => ({ ...prev, expiresAt: dateStr }));
    }
  };

  const addDaysToExpiry = (days: number, isEdit: boolean) => {
    const current = isEdit ? editForm.expiresAt : addForm.expiresAt;
    const base = current ? new Date(current) : new Date();
    const target = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
    const dateStr = toDateTimeLocalInput(target);
    if (isEdit) {
      setEditForm(prev => ({ ...prev, expiresAt: dateStr }));
    } else {
      setAddForm(prev => ({ ...prev, expiresAt: dateStr }));
    }
  };

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/clients');
      const data = await res.json();
      setClients(Array.isArray(data) ? data : []);
    } catch {
      showToast('Erro ao carregar clientes');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadClients(); }, [loadClients]);

  useEffect(() => {
    let list = clients;

    // Filtro de status
    if (statusFilter === 'active') {
      list = list.filter(c => c.isActive && (!c.expiresAt || new Date(c.expiresAt) >= now));
    } else if (statusFilter === 'expired') {
      list = list.filter(c => c.expiresAt && new Date(c.expiresAt) < now);
    } else if (statusFilter === 'inactive') {
      list = list.filter(c => !c.isActive);
    }

    // Busca textual
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(c =>
        c.username.toLowerCase().includes(q) ||
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.notes && c.notes.toLowerCase().includes(q))
      );
    }

    setFiltered(list);
  }, [search, statusFilter, clients]);

  const lookupServerExpiry = async (
    parsed: { xtreamUrl: string; username: string; password: string },
    target: 'add' | 'edit',
    previousExpiry: string,
  ) => {
    const requestId = ++expiryLookupRequest.current;
    setExpiryLookupMessage('Consultando validade no servidor...');
    try {
      const response = await fetch('/api/xtream/account-expiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Falha ao consultar a validade.');
      if (requestId !== expiryLookupRequest.current) return;

      const expiry = toDateTimeLocalInput(data.expiresAt);
      if (target === 'add') {
        setAddForm(prev => prev.expiresAt === previousExpiry ? { ...prev, expiresAt: expiry } : prev);
      } else {
        setEditForm(prev => prev.expiresAt === previousExpiry ? { ...prev, expiresAt: expiry } : prev);
      }
      setExpiryLookupMessage(expiry
        ? 'Validade do servidor preenchida automaticamente.'
        : 'Credenciais confirmadas; o servidor não informou data de vencimento.');
    } catch (error) {
      if (requestId === expiryLookupRequest.current) {
        setExpiryLookupMessage(error instanceof Error ? error.message : 'Não foi possível consultar a validade.');
      }
    }
  };

  const handleM3uAddChange = (val: string) => {
    setM3uInput(val);
    const parsed = parseM3uLink(val);
    if (parsed && parsed.username && parsed.password) {
      setAddForm(prev => ({
        ...prev,
        xtreamUrl: parsed.xtreamUrl,
        username: parsed.username,
        password: parsed.password,
      }));
      setM3uSuccess(true);
      void lookupServerExpiry(parsed, 'add', addForm.expiresAt);
    } else {
      expiryLookupRequest.current++;
      setM3uSuccess(false);
      setExpiryLookupMessage('');
    }
  };

  const handleM3uEditChange = (val: string) => {
    setM3uInput(val);
    const parsed = parseM3uLink(val);
    if (parsed && parsed.username && parsed.password) {
      setEditForm(prev => ({
        ...prev,
        xtreamUrl: parsed.xtreamUrl,
        username: parsed.username,
        password: parsed.password,
      }));
      setM3uSuccess(true);
      void lookupServerExpiry(parsed, 'edit', editForm.expiresAt);
    } else {
      expiryLookupRequest.current++;
      setM3uSuccess(false);
      setExpiryLookupMessage('');
    }
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(c => c.id)));
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.username || !addForm.password || !addForm.xtreamUrl) {
      showToast('Preencha os campos obrigatórios');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(addForm),
      });
      if (!res.ok) throw new Error();
      setShowAddModal(false);
      setAddForm({ ...EMPTY_FORM });
      setM3uInput('');
      setM3uSuccess(false);
      showToast('Cliente criado com sucesso!');
      loadClients();
    } catch {
      showToast('Erro ao criar cliente');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editClient) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${editClient.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      if (!res.ok) throw new Error();
      setShowEditModal(false);
      setEditClient(null);
      setM3uInput('');
      setM3uSuccess(false);
      showToast('Cliente atualizado!');
      loadClients();
    } catch {
      showToast('Erro ao atualizar cliente');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja realmente excluir este cliente?')) return;
    try {
      await fetch(`/api/clients/${id}`, { method: 'DELETE' });
      showToast('Cliente excluído');
      loadClients();
    } catch {
      showToast('Erro ao excluir cliente');
    }
  };

  const handleToggleActive = async (client: Client) => {
    try {
      await fetch(`/api/clients/${client.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...client, isActive: !client.isActive }),
      });
      loadClients();
    } catch {
      showToast('Erro ao alterar status');
    }
  };

  const handleBulkUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkUrl.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/clients/bulk-update-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selected), xtreamUrl: bulkUrl.trim() }),
      });
      if (!res.ok) throw new Error();
      setShowBulkModal(false);
      setBulkUrl('');
      setSelected(new Set());
      showToast('URLs atualizadas em massa!');
      loadClients();
    } catch {
      showToast('Erro ao atualizar em massa');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, background: '#a855f7', color: '#fff', padding: '12px 24px', borderRadius: '8px', fontWeight: 700, zIndex: 999, boxShadow: '0 8px 24px rgba(168,85,247,0.4)' }}>
          {toast}
        </div>
      )}

      {/* Abas Unificadas: Clientes & Ativação MAC */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', background: '#110620', padding: '6px', borderRadius: '12px', border: '1px solid #2d124d', width: 'fit-content', flexWrap: 'wrap' }}>
        <a href="/admin/clients" style={{ padding: '8px 18px', borderRadius: '8px', background: '#a855f7', color: '#fff', fontWeight: 700, fontSize: '0.85rem', textDecoration: 'none' }}>
          👤 Clientes Xtream
        </a>
        <a href="/admin/devices" style={{ padding: '8px 18px', borderRadius: '8px', background: 'transparent', color: '#a1a1aa', fontWeight: 600, fontSize: '0.85rem', textDecoration: 'none' }}>
          📱 Ativação MAC / Dispositivos
        </a>
      </div>

      {/* Header */}
      <div className="mobile-stack" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ color: '#fff', fontSize: '1.6rem', fontWeight: 800, margin: 0 }}>Gerenciador de Clientes Xtream</h1>
          <p style={{ color: '#888', fontSize: '0.85rem', margin: '4px 0 0' }}>{clients.length} cliente(s) no seu painel</p>
        </div>
        <div className="mobile-stack" style={{ display: 'flex', gap: '10px' }}>
          {selected.size > 0 && (
            <button onClick={() => setShowBulkModal(true)} style={{ ...btnGray, borderColor: '#a855f7', color: '#fff' }}>
              Massa ({selected.size})
            </button>
          )}
          <button onClick={() => { setM3uInput(''); setM3uSuccess(false); setAddForm({ ...EMPTY_FORM }); setShowAddModal(true); }} style={btnPurple}>
            + Novo Cliente
          </button>
        </div>
      </div>

      {/* Busca e Filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
        <input
          type="text"
          placeholder="🔍 Buscar por nome, usuário ou observação..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full md:max-w-md px-4 py-3 bg-[#161616] border border-[#2e2e2e] rounded-xl text-white text-sm focus:outline-none focus:border-[#a855f7] transition-colors"
        />
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'all' ? 'bg-[#a855f7] text-white shadow-md shadow-purple-900/30' : 'bg-[#181818] border border-[#333] text-gray-400 hover:text-white'
            }`}
          >
            Todos ({clients.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'active' ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/30' : 'bg-[#181818] border border-[#333] text-gray-400 hover:text-white'
            }`}
          >
            Ativos ({clients.filter(c => c.isActive && (!c.expiresAt || new Date(c.expiresAt) >= now)).length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('expired')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'expired' ? 'bg-red-600 text-white shadow-md shadow-red-900/30' : 'bg-[#181818] border border-[#333] text-gray-400 hover:text-white'
            }`}
          >
            Vencidos ({clients.filter(c => c.expiresAt && new Date(c.expiresAt) < now).length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('inactive')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === 'inactive' ? 'bg-zinc-700 text-white shadow-md' : 'bg-[#181818] border border-[#333] text-gray-400 hover:text-white'
            }`}
          >
            Inativos ({clients.filter(c => !c.isActive).length})
          </button>
        </div>
      </div>

      {/* Visão Mobile: Cards Elegantes */}
      <div className="md:hidden space-y-3.5 mb-8">
        {loading ? (
          <div className="p-8 text-center text-gray-500 text-sm">Carregando clientes...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-gray-500 text-sm bg-[#141414] rounded-xl border border-[#222]">
            Nenhum cliente encontrado
          </div>
        ) : (
          filtered.map(c => {
            const isExpired = c.expiresAt ? new Date(c.expiresAt) < now : false;
            return (
              <div key={c.id} className="bg-[#141414] border border-[#222] rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-bold text-white text-base">{c.username}</div>
                    <div className="text-xs text-gray-400 font-medium">{c.name || 'Sem nome'}</div>
                  </div>
                  <button onClick={() => handleToggleActive(c)}>
                    <Badge active={c.isActive} expired={isExpired} />
                  </button>
                </div>

                <div className="bg-[#1a1a1a] rounded-lg p-2.5 text-xs space-y-1 text-gray-300">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Servidor:</span>
                    <span className="font-mono text-[11px] truncate max-w-[180px] text-gray-400">{c.xtreamUrl}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Senha:</span>
                    <span className="font-mono text-gray-300">{c.password}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">Vencimento:</span>
                    <span className={isExpired ? 'text-red-400 font-bold' : ''}>
                      {c.expiresAt ? new Date(c.expiresAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Sem validade'}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => copyWhatsApp(c)}
                    className="bg-emerald-950/60 hover:bg-emerald-900 text-emerald-400 border border-emerald-800 font-bold py-2 px-3 rounded-lg text-xs flex items-center justify-center gap-1 transition-colors"
                    title="Copiar credenciais para WhatsApp"
                  >
                    📱 Zap
                  </button>
                  <button
                    onClick={() => {
                      setEditClient(c);
                      setEditForm({
                        username: c.username, password: c.password,
                        name: c.name || '', xtreamUrl: c.xtreamUrl,
                        expiresAt: toDateTimeLocalInput(c.expiresAt),
                        notes: c.notes || '', isActive: c.isActive,
                      });
                      setM3uInput('');
                      setM3uSuccess(false);
                      setShowEditModal(true);
                    }}
                    className="flex-1 bg-[#a855f7] hover:bg-[#9333ea] text-white font-bold py-2 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    ✏️ Editar
                  </button>
                  <button
                    onClick={() => handleDelete(c.id)}
                    className="bg-[#222] hover:bg-red-950/60 text-red-400 border border-[#333] px-3 py-2 rounded-lg text-xs"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Visão Desktop: Tabela Completa */}
      <div className="hidden md:block table-container" style={{ background: '#111', border: '1px solid #222', borderRadius: '12px', overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: '850px', borderCollapse: 'collapse', color: '#ccc', fontSize: '0.88rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #222', background: '#161616', textAlign: 'left' }}>
              <th style={{ padding: '14px 16px', width: '36px' }}>
                <input type="checkbox" checked={filtered.length > 0 && selected.size === filtered.length} onChange={selectAll} />
              </th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600 }}>USUÁRIO / SENHA</th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600 }}>CLIENTE</th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600 }}>URL XTREAM</th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600 }}>STATUS</th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600 }}>VENCIMENTO</th>
              <th style={{ padding: '14px 16px', color: '#888', fontWeight: 600, textAlign: 'right' }}>AÇÕES</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#555' }}>Carregando...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#555' }}>Nenhum cliente encontrado</td></tr>
            ) : filtered.map(c => {
              const isExpired = c.expiresAt ? new Date(c.expiresAt) < now : false;
              return (
                <tr key={c.id} style={{ borderBottom: '1px solid #1a1a1a' }}>
                  <td style={{ padding: '14px 16px' }}>
                    <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
                  </td>
                  <td style={{ padding: '14px 16px' }}>
                    <div style={{ color: '#fff', fontWeight: 700 }}>{c.username}</div>
                    <div style={{ fontSize: '0.78rem', color: '#888', fontFamily: 'monospace' }}>Pass: {c.password}</div>
                  </td>
                  <td style={{ padding: '14px 16px' }}>{c.name || '-'}</td>
                  <td style={{ padding: '14px 16px', fontFamily: 'monospace', fontSize: '0.8rem', color: '#888' }}>{c.xtreamUrl}</td>
                  <td style={{ padding: '14px 16px' }}>
                    <button onClick={() => handleToggleActive(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                      <Badge active={c.isActive} expired={isExpired} />
                    </button>
                  </td>
                  <td style={{ padding: '14px 16px', color: isExpired ? '#f87171' : '#a1a1aa', fontWeight: isExpired ? 700 : 400, fontSize: '0.82rem' }}>
                    <div>{c.expiresAt ? new Date(c.expiresAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '-'}</div>
                    <div style={{ fontSize: '0.7rem', color: '#71717a', marginTop: '2px' }}>Criado: {new Date(c.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                  </td>
                  <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                    <button
                      onClick={() => copyWhatsApp(c)}
                      style={{ ...btnGray, padding: '6px 10px', fontSize: '0.8rem', marginRight: '6px', background: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)', color: '#34d399' }}
                      title="Copiar dados para WhatsApp"
                    >
                      📱 Zap
                    </button>
                    <button
                      onClick={() => {
                        setEditClient(c);
                        setEditForm({
                          username: c.username, password: c.password,
                          name: c.name || '', xtreamUrl: c.xtreamUrl,
                          expiresAt: toDateTimeLocalInput(c.expiresAt),
                          notes: c.notes || '', isActive: c.isActive,
                        });
                        setM3uInput('');
                        setM3uSuccess(false);
                        setShowEditModal(true);
                      }}
                      style={{ ...btnGray, padding: '6px 12px', fontSize: '0.8rem', marginRight: '6px' }}
                    >
                      Editar
                    </button>
                    <button onClick={() => handleDelete(c.id)} style={{ ...btnGray, padding: '6px 10px', fontSize: '0.8rem', color: '#f87171' }}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modal Add */}
      {showAddModal && (
        <ModalOverlay onClose={() => setShowAddModal(false)}>
          <ModalTitle>Novo Cliente Xtream</ModalTitle>

          {/* Parser M3U */}
          <div style={{ background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '10px', padding: '14px', marginBottom: '18px' }}>
            <div style={{ color: '#c084fc', fontWeight: 'bold', fontSize: '0.82rem', marginBottom: '6px' }}>
              ⚡ Preenchimento Rápido por Link M3U / HLS / SSIPTV:
            </div>
            <input
              type="text"
              placeholder="Cole o link M3U aqui..."
              value={m3uInput}
              onChange={e => handleM3uAddChange(e.target.value)}
              style={{ ...inputStyle, border: '1px solid #a855f7', fontSize: '0.82rem' }}
            />
            {m3uSuccess && (
              <div style={{ marginTop: '6px', color: '#4ade80', fontSize: '0.75rem', fontWeight: 'bold' }}>
                ✓ Link identificado! Dados preenchidos automaticamente.
              </div>
            )}
            {expiryLookupMessage && (
              <div style={{ marginTop: '6px', color: expiryLookupMessage.startsWith('Validade') || expiryLookupMessage.startsWith('Credenciais') ? '#4ade80' : '#fbbf24', fontSize: '0.75rem' }}>
                {expiryLookupMessage}
              </div>
            )}
          </div>

          <form onSubmit={handleAdd}>
            <FormField label="Usuário *" value={addForm.username} onChange={v => setAddForm({ ...addForm, username: v })} placeholder="usuario" />
            <FormField label="Senha *" value={addForm.password} onChange={v => setAddForm({ ...addForm, password: v })} type="text" placeholder="senha" />
            <FormField label="Nome do Cliente" value={addForm.name} onChange={v => setAddForm({ ...addForm, name: v })} placeholder="ex: João Silva" />
            <FormField label="URL do Servidor Xtream *" value={addForm.xtreamUrl} onChange={v => setAddForm({ ...addForm, xtreamUrl: v })} placeholder="http://servidor.pro:80" />
            
            <div style={{ marginBottom: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <label style={labelStyle}>Data de Vencimento</label>
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => addHoursToExpiry(2, false)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+2h</button>
                  <button type="button" onClick={() => addHoursToExpiry(6, false)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+6h</button>
                  <button type="button" onClick={() => addHoursToExpiry(24, false)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+24h</button>
                  <button type="button" onClick={() => addDaysToExpiry(30, false)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+30d</button>
                  <button type="button" onClick={() => addDaysToExpiry(90, false)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+90d</button>
                  <button type="button" onClick={() => addDaysToExpiry(365, false)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+1 ano</button>
                </div>
              </div>
              <input type="datetime-local" style={inputStyle} value={addForm.expiresAt} onChange={e => setAddForm({ ...addForm, expiresAt: e.target.value })} />
            </div>

            <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid #2d2d3a', borderRadius: '10px', padding: '12px', marginBottom: '14px' }}>
              <div style={{ color: '#e4e4e7', fontWeight: 700, fontSize: '0.8rem', marginBottom: '8px' }}>
                📱 Vincular TV / App agora (opcional — entra automático sem digitar senha)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <FormField label="MAC do Aparelho" value={addForm.macAddress} onChange={v => setAddForm({ ...addForm, macAddress: v })} placeholder="00:1A:79:XX:XX:XX" />
                <FormField label="Chave (Key)" value={addForm.deviceKey} onChange={v => setAddForm({ ...addForm, deviceKey: v })} placeholder="A7F9K2M4" />
              </div>
            </div>

            <FormField label="Observações" value={addForm.notes} onChange={v => setAddForm({ ...addForm, notes: v })} placeholder="Plano mensal, telefone, etc." />
            
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button type="button" onClick={() => setShowAddModal(false)} style={btnGray}>Cancelar</button>
              <button type="submit" disabled={saving} style={btnPurple}>{saving ? 'Salvando...' : 'Criar Cliente'}</button>
            </div>
          </form>
        </ModalOverlay>
      )}

      {/* Modal Edit */}
      {showEditModal && (
        <ModalOverlay onClose={() => setShowEditModal(false)}>
          <ModalTitle>Editar Cliente Xtream</ModalTitle>

          {/* Parser M3U */}
          <div style={{ background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '10px', padding: '14px', marginBottom: '18px' }}>
            <div style={{ color: '#c084fc', fontWeight: 'bold', fontSize: '0.82rem', marginBottom: '6px' }}>
              ⚡ Substituir por Link M3U / HLS / SSIPTV:
            </div>
            <input
              type="text"
              placeholder="Cole o link M3U para substituir..."
              value={m3uInput}
              onChange={e => handleM3uEditChange(e.target.value)}
              style={{ ...inputStyle, border: '1px solid #a855f7', fontSize: '0.82rem' }}
            />
            {m3uSuccess && (
              <div style={{ marginTop: '6px', color: '#4ade80', fontSize: '0.75rem', fontWeight: 'bold' }}>
                ✓ Link identificado! Dados preenchidos automaticamente.
              </div>
            )}
            {expiryLookupMessage && (
              <div style={{ marginTop: '6px', color: expiryLookupMessage.startsWith('Validade') || expiryLookupMessage.startsWith('Credenciais') ? '#4ade80' : '#fbbf24', fontSize: '0.75rem' }}>
                {expiryLookupMessage}
              </div>
            )}
          </div>

          <form onSubmit={handleEdit}>
            <FormField label="Usuário *" value={editForm.username} onChange={v => setEditForm({ ...editForm, username: v })} />
            <FormField label="Senha *" value={editForm.password} onChange={v => setEditForm({ ...editForm, password: v })} type="text" />
            <FormField label="Nome do Cliente" value={editForm.name} onChange={v => setEditForm({ ...editForm, name: v })} />
            <FormField label="URL do Servidor Xtream *" value={editForm.xtreamUrl} onChange={v => setEditForm({ ...editForm, xtreamUrl: v })} />
            
            <div style={{ marginBottom: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <label style={labelStyle}>Data de Vencimento</label>
                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => addHoursToExpiry(2, true)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+2h</button>
                  <button type="button" onClick={() => addHoursToExpiry(6, true)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+6h</button>
                  <button type="button" onClick={() => addHoursToExpiry(24, true)} style={{ background: '#1e293b', border: '1px solid #334155', color: '#93c5fd', fontSize: '0.7rem', padding: '2px 7px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+24h</button>
                  <button type="button" onClick={() => addDaysToExpiry(30, true)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+30d</button>
                  <button type="button" onClick={() => addDaysToExpiry(90, true)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+90d</button>
                  <button type="button" onClick={() => addDaysToExpiry(365, true)} style={{ background: '#252530', border: '1px solid #444', color: '#c084fc', fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>+1 ano</button>
                </div>
              </div>
              <input type="datetime-local" style={inputStyle} value={editForm.expiresAt} onChange={e => setEditForm({ ...editForm, expiresAt: e.target.value })} />
            </div>

            <FormField label="Observações" value={editForm.notes} onChange={v => setEditForm({ ...editForm, notes: v })} />
            
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button type="button" onClick={() => setShowEditModal(false)} style={btnGray}>Cancelar</button>
              <button type="submit" disabled={saving} style={btnPurple}>{saving ? 'Salvando...' : 'Salvar Alterações'}</button>
            </div>
          </form>
        </ModalOverlay>
      )}

      {/* Modal Bulk */}
      {showBulkModal && (
        <ModalOverlay onClose={() => setShowBulkModal(false)}>
          <ModalTitle>Mudar URL em Massa</ModalTitle>
          <p style={{ color: '#888', fontSize: '0.88rem', margin: '0 0 20px' }}>
            Atualizando URL para <strong>{selected.size}</strong> cliente(s) selecionado(s).
          </p>
          <form onSubmit={handleBulkUpdate}>
            <FormField label="Nova URL Xtream *" value={bulkUrl} onChange={setBulkUrl} placeholder="http://novo-servidor.pro" />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px' }}>
              <button type="button" onClick={() => setShowBulkModal(false)} style={btnGray}>Cancelar</button>
              <button type="submit" disabled={saving} style={btnPurple}>{saving ? 'Atualizando...' : 'Atualizar Todos'}</button>
            </div>
          </form>
        </ModalOverlay>
      )}
    </div>
  );
}
