'use client';
import { useState, useEffect, useCallback } from 'react';

interface TrendingItem {
  id: string;
  contentId: string;
  title: string;
  type: string;
  posterUrl?: string | null;
  viewCount: number;
  lastViewedAt: string;
}

export default function TrendingPage() {
  const [items, setItems] = useState<TrendingItem[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'vod' | 'series'>('all');
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadTrending = useCallback(async () => {
    setLoading(true);
    try {
      const url = filterType === 'all'
        ? '/api/content/trending?limit=100'
        : `/api/content/trending?type=${filterType}&limit=100`;
      const res = await fetch(url);
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
      setSelectedIds(new Set());
    } catch (err) {
      console.error(err);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [filterType]);

  useEffect(() => {
    loadTrending();
  }, [loadTrending]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/content/trending', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: pendingDeleteIds }),
      });
      if (!res.ok) throw new Error();
      const deletedCount = pendingDeleteIds.length;
      setItems((prev) => prev.filter((item) => !pendingDeleteIds.includes(item.id)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        pendingDeleteIds.forEach((id) => next.delete(id));
        return next;
      });
      setPendingDeleteIds(null);
      showToast(deletedCount === 1 ? 'Item removido dos mais assistidos.' : `${deletedCount} itens removidos dos mais assistidos.`);
    } catch {
      showToast('Erro ao remover item(ns).');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl w-full">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#7c3aed] text-white px-5 py-3 rounded-xl font-bold text-sm shadow-xl">
          {toast}
        </div>
      )}

      {pendingDeleteIds && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141418] border border-[#2d2d38] rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h2 className="text-lg font-extrabold text-white mb-2">Remover dos Mais Assistidos?</h2>
            <p className="text-sm text-gray-400 mb-6">
              {pendingDeleteIds.length === 1
                ? 'Esta ação vai remover este título do ranking de mais assistidos.'
                : `Esta ação vai remover ${pendingDeleteIds.length} títulos selecionados do ranking de mais assistidos.`}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDeleteIds(null)}
                className="px-4 py-2 rounded-lg bg-[#23232b] text-gray-300 hover:text-white text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-bold"
              >
                {deleting ? 'Removendo...' : 'Apagar'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2">
            <span>🔥</span> Conteúdos Mais Assistidos (Top Views)
          </h1>
          <p className="text-gray-400 text-xs md:text-sm mt-1">
            Métricas em tempo real de reprodução de filmes e séries por todos os seus clientes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {items.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              className="px-3 py-1.5 rounded-xl bg-[#1f1f24] border border-[#333] text-xs font-semibold text-gray-300 hover:text-white transition-colors"
            >
              {selectedIds.size === items.length ? 'Desmarcar todos' : 'Selecionar todos'}
            </button>
          )}

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setPendingDeleteIds(Array.from(selectedIds))}
              className="px-3.5 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-colors"
            >
              <span>🗑️</span> Apagar ({selectedIds.size})
            </button>
          )}

          <div className="flex bg-[#1f1f1f] p-1 rounded-xl border border-[#333]">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'all' ? 'bg-[#a855f7] text-white shadow-md' : 'text-gray-400 hover:text-white'
              }`}
            >
              Todos
            </button>
            <button
              onClick={() => setFilterType('vod')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'vod' ? 'bg-[#a855f7] text-white shadow-md' : 'text-gray-400 hover:text-white'
              }`}
            >
              🎬 Filmes
            </button>
            <button
              onClick={() => setFilterType('series')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filterType === 'series' ? 'bg-[#a855f7] text-white shadow-md' : 'text-gray-400 hover:text-white'
              }`}
            >
              📺 Séries
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-gray-500 text-sm">Carregando métricas de audiência...</div>
      ) : items.length === 0 ? (
        <div className="bg-[#141414] border border-[#222] rounded-2xl p-12 text-center text-gray-400 text-sm">
          Nenhuma visualização registrada ainda. Conforme os clientes derem play no app, os dados aparecerão aqui em tempo real!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item, index) => {
            const isSelected = selectedIds.has(item.id);
            return (
              <div
                key={item.id}
                onClick={() => toggleSelect(item.id)}
                className={`cursor-pointer bg-[#141414] rounded-2xl p-4 flex gap-3 items-center shadow-md relative overflow-hidden group border transition-all ${
                  isSelected
                    ? 'border-[#a855f7] bg-[#1a1325]'
                    : 'border-[#222] hover:border-[#444]'
                }`}
              >
                {/* Checkbox de seleção */}
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelect(item.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-4 h-4 accent-[#a855f7] shrink-0 cursor-pointer"
                  aria-label={`Selecionar ${item.title}`}
                />

                {/* Badge Rank */}
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-sm shrink-0 ${
                    index === 0
                      ? 'bg-yellow-500 text-black shadow-lg shadow-yellow-500/30'
                      : index === 1
                      ? 'bg-slate-300 text-black shadow-md'
                      : index === 2
                      ? 'bg-amber-700 text-white shadow-md'
                      : 'bg-[#222] text-gray-400'
                  }`}
                >
                  #{index + 1}
                </div>

                {/* Poster se existir */}
                {item.posterUrl ? (
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    className="w-12 h-16 object-cover rounded-lg bg-[#222] shrink-0"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-12 h-16 rounded-lg bg-[#222] flex items-center justify-center text-gray-500 shrink-0">
                    {item.type === 'vod' ? '🎬' : '📺'}
                  </div>
                )}

                {/* Detalhes */}
                <div className="min-w-0 flex-1">
                  <h3 className="text-white text-sm font-bold truncate group-hover:text-[#a855f7] transition-colors">
                    {item.title}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-[#222] text-gray-300">
                      {item.type === 'vod' ? 'Filme' : 'Série'}
                    </span>
                    <span className="text-xs font-bold text-purple-400 flex items-center gap-1">
                      <span>🔥</span> {item.viewCount} {item.viewCount === 1 ? 'play' : 'plays'}
                    </span>
                  </div>
                  <span className="text-[10px] text-gray-500 block mt-0.5 truncate">
                    Último: {new Date(item.lastViewedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                {/* Lixeira individual */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingDeleteIds([item.id]);
                  }}
                  title="Remover dos mais assistidos"
                  className="p-1.5 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  🗑️
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
