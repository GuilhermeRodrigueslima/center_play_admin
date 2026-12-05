'use client';

import { useEffect, useState } from 'react';

interface ProfileData {
  reseller?: { role?: string; username?: string; name?: string | null; monthlyPrice?: number | string | null; subscriptionExpiresAt?: string | null; createdAt?: string | null };
  devices?: { total?: number; count?: number; active?: number };
  clients?: { total?: number; count?: number; active?: number };
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  // Formulário de alteração de senha
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch('/api/reseller/profile', { cache: 'no-store' })
      .then(async (res) => res.ok ? await res.json() as ProfileData : null)
      .then((data) => { if (mounted && data) setProfile(data); })
      .catch((error: unknown) => console.error(error))
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setMessage({ text: 'A confirmação de senha não confere.', type: 'error' });
      return;
    }

    if (newPassword.length < 6) {
      setMessage({ text: 'A nova senha deve ter no mínimo 6 caracteres.', type: 'error' });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/reseller/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || 'Erro ao alterar senha.', type: 'error' });
      } else {
        setMessage({ text: 'Senha alterada com sucesso!', type: 'success' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setMessage({ text: 'Falha na conexão com o servidor.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const isReseller = profile?.reseller?.role !== 'master';

  return (
    <div className="max-w-4xl w-full">
      {/* Top Header */}
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2">
          <span>🛡️</span> Minha Conta
        </h1>
        <p className="text-gray-400 text-xs md:text-sm mt-1">
          Informações da sua credencial de revenda e segurança da conta.
        </p>
      </div>

      {loading ? (
        <div className="p-8 text-center text-gray-500 bg-[#141414] rounded-2xl">
          Carregando informações da conta...
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Card Resumo do Revendedor */}
          <div className="space-y-4">
            <div className="bg-[#141414] border border-[#2d124d] rounded-2xl p-6 shadow-lg">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-xl bg-[#a855f7]/20 border border-[#a855f7] flex items-center justify-center text-2xl">
                  {isReseller ? '🤝' : '👑'}
                </div>
                <div>
                  <h2 className="font-black text-lg text-white">
                    {profile?.reseller?.name || profile?.reseller?.username || 'Usuário'}
                  </h2>
                  <div className="text-xs text-purple-300">
                    {isReseller ? 'Revendedor Oficial Center Play' : 'Conta Master do Sistema'}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#222] text-sm">
                <div className="py-2.5 flex justify-between">
                  <span className="text-gray-400">Usuário de Login</span>
                  <span className="font-mono font-bold text-white">{profile?.reseller?.username}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-gray-400">Status da Conta</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-950 text-emerald-400 border border-emerald-800">
                    ⚡ Ativo
                  </span>
                </div>
                {profile?.reseller?.createdAt && (
                  <div className="py-2.5 flex justify-between">
                    <span className="text-gray-400">Membro desde</span>
                    <span className="text-gray-300">
                      {new Date(profile.reseller.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {isReseller && profile?.reseller && (
              <div className="bg-[#141414] border border-amber-800/60 rounded-2xl p-5 shadow-lg">
                <h3 className="font-bold text-amber-200 mb-3">Mensalidade do painel</h3>
                <div className="text-sm text-gray-300">
                  <div className="flex justify-between gap-3 py-1"><span>Valor mensal</span><strong>{profile.reseller.monthlyPrice == null ? 'A definir' : Number(profile.reseller.monthlyPrice).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></div>
                  <div className="flex justify-between gap-3 py-1"><span>Vencimento</span><strong>{profile.reseller.subscriptionExpiresAt ? new Date(profile.reseller.subscriptionExpiresAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não definido'}</strong></div>
                  <p className="text-xs text-gray-500 mt-2">O painel é bloqueado na data de vencimento. Fale com o administrador sobre pagamento ou liberação em confiança.</p>
                </div>
              </div>
            )}

            {/* Métricas do Revendedor */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#141414] border border-[#222] rounded-2xl p-4 text-center">
                <div className="text-2xl font-black text-[#a855f7]">
                  {profile?.devices?.total ?? profile?.devices?.count ?? 0}
                </div>
                <div className="text-xs text-gray-400 font-semibold mt-1">📺 Aparelhos MAC</div>
                <div className="text-[11px] text-emerald-400 mt-1">
                  {profile?.devices?.active ?? 0} ativos
                </div>
              </div>
              <div className="bg-[#141414] border border-[#222] rounded-2xl p-4 text-center">
                <div className="text-2xl font-black text-blue-400">
                  {profile?.clients?.total ?? profile?.clients?.count ?? 0}
                </div>
                <div className="text-xs text-gray-400 font-semibold mt-1">👤 Clientes Xtream</div>
                <div className="text-[11px] text-emerald-400 mt-1">
                  {profile?.clients?.active ?? 0} ativos
                </div>
              </div>
            </div>
          </div>

          {/* Card Troca de Senha */}
          <div className="bg-[#141414] border border-[#2d124d] rounded-2xl p-6 shadow-lg h-fit">
            <h2 className="font-bold text-lg text-white mb-2 flex items-center gap-2">
              <span>🔒</span> Alterar Senha de Acesso
            </h2>
            <p className="text-xs text-gray-400 mb-5">
              {isReseller
                ? 'Troque sua senha periodicamente para manter suas ativações e clientes em segurança.'
                : 'A senha master é configurada através da variável de ambiente no servidor.'}
            </p>

            {isReseller ? (
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div>
                  <label className="block text-xs text-gray-300 font-bold mb-1.5">Senha Atual</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Digite sua senha atual"
                    className="w-full p-3 rounded-xl bg-[#0b0414] border border-[#333] text-white text-sm focus:border-[#a855f7] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-300 font-bold mb-1.5">Nova Senha</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo de 6 dígitos"
                    className="w-full p-3 rounded-xl bg-[#0b0414] border border-[#333] text-white text-sm focus:border-[#a855f7] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-300 font-bold mb-1.5">Confirmar Nova Senha</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a nova senha"
                    className="w-full p-3 rounded-xl bg-[#0b0414] border border-[#333] text-white text-sm focus:border-[#a855f7] outline-none"
                  />
                </div>

                {message && (
                  <div
                    className={`p-3 rounded-xl text-xs font-bold ${
                      message.type === 'success'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'bg-red-950 text-red-300 border border-red-800'
                    }`}
                  >
                    {message.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-3 rounded-xl bg-[#a855f7] hover:bg-[#9333ea] disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-purple-900/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {saving ? 'Atualizando...' : 'Atualizar Minha Senha'}
                </button>
              </form>
            ) : (
              <div className="p-4 bg-[#1b0b2e]/60 border border-[#4a1575] rounded-xl text-xs text-purple-200 leading-relaxed">
                ℹ️ Como administrador Master, sua senha é gerida via <code className="font-mono bg-black/40 px-1 py-0.5 rounded">ADMIN_PASSWORD</code> no painel da Vercel.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
