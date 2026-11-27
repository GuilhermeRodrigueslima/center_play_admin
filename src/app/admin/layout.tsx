'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [session, setSession] = useState<{ role: 'master' | 'reseller'; username?: string; name?: string } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    let mounted = true;
    const validateSession = async () => {
      try {
        const res = await fetch('/api/session', { cache: 'no-store' });
        if (!res.ok) {
          if (!mounted) return;
          setSession(null);
          if (pathname !== '/admin/login') window.location.replace('/admin/login');
          return;
        }
        const data = await res.json();
        if (mounted && data?.role) setSession(data);
      } catch {
        if (!mounted) return;
        setSession(null);
        if (pathname !== '/admin/login') window.location.replace('/admin/login');
      }
    };
    void validateSession();
    const timer = window.setInterval(() => { void validateSession(); }, 30_000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await fetch('/api/admin-auth/logout', { method: 'POST' });
    } catch {}
    window.location.replace('/admin/login');
  };

  const role = session?.role;

  const navItems = [
    { href: '/admin', label: 'Dashboard', icon: '📊' },
    { href: '/admin/devices', label: 'Ativação MAC', icon: '📺' },
    { href: '/admin/clients', label: 'Clientes Xtream', icon: '👤' },
    ...(role === 'master'
      ? [
          { href: '/admin/trending', label: 'Mais Assistidos', icon: '🔥' },
          { href: '/admin/resellers', label: 'Revendedores', icon: '🤝' },
          { href: '/admin/settings', label: 'Configurações', icon: '⚙️' },
        ]
      : []),
    { href: '/admin/profile', label: 'Minha Conta', icon: '🛡️' },
  ];

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#080311]/90 text-white" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-black/70 z-40 md:hidden backdrop-blur-sm"
        />
      )}

      {/* Sidebar Desktop & Drawer Mobile */}
      <aside
        className={`fixed md:sticky top-0 left-0 h-screen w-64 bg-[#110620]/95 border-r border-[#2d124d] z-50 flex flex-col transition-transform duration-300 ease-in-out ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-5 border-b border-[#2d124d] flex items-center justify-between">
          <div>
            <div className="text-[#a855f7] text-xl font-black tracking-wider flex items-center gap-1.5">
              <span>⚡</span> CENTER PLAY
            </div>
            <div className="text-[#a1a1aa] text-[10px] tracking-widest uppercase font-semibold">
              {role === 'reseller' ? 'Painel do Revendedor' : 'Painel Master'}
            </div>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-gray-400 hover:text-white p-2 text-xl"
          >
            ✕
          </button>
        </div>

        {/* Informações do usuário logado */}
        {session && (
          <div className="px-4 py-3 border-b border-[#2d124d]/60 bg-[#160829]/60 flex items-center justify-between">
            <div className="min-w-0 pr-2">
              <div className="text-xs font-bold text-white truncate">
                {session.name || session.username}
              </div>
              <div className="text-[10px] text-purple-300 font-medium">
                {role === 'reseller' ? 'Revendedor Autorizado' : 'Administrador Master'}
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${role === 'reseller' ? 'bg-purple-900/60 text-purple-300 border border-purple-700' : 'bg-emerald-950 text-emerald-400 border border-emerald-800'}`}>
              {role === 'reseller' ? 'REVENDA' : 'MASTER'}
            </span>
          </div>
        )}

        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsSidebarOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                  isActive
                    ? 'bg-[#a855f7] text-white shadow-lg shadow-purple-900/40'
                    : 'text-gray-400 hover:bg-[#1f0e38] hover:text-white'
                }`}
              >
                <span className="text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Botão Sair */}
        <div className="p-3 border-t border-[#2d124d] space-y-2">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 text-red-300 text-xs font-bold border border-red-900/50 transition-colors"
          >
            <span>🚪</span> Sair da Conta
          </button>
          <div className="text-[#888] text-[11px] text-center">
            Center Play v2.0 • Pro Edition
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-6">
        {/* Header Mobile */}
        <header className="md:hidden h-14 bg-[#110620]/95 border-b border-[#2d124d] flex items-center justify-between px-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="text-white p-2 -ml-2 rounded-md hover:bg-[#1f0e38] focus:outline-none"
              aria-label="Menu"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="text-[#a855f7] font-black text-lg">CENTER PLAY</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/devices"
              className="bg-[#a855f7] hover:bg-[#9333ea] text-white text-xs font-bold px-3 py-1.5 rounded-md flex items-center gap-1 shadow-md shadow-purple-900/30"
            >
              <span>➕</span> Ativar
            </Link>
            <button
              onClick={handleLogout}
              className="p-1.5 text-gray-400 hover:text-white"
              title="Sair"
            >
              🚪
            </button>
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto overflow-x-hidden">
          {children}
        </main>

        {/* Bottom Navigation Bar for Mobile Phones */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-[#110620]/95 border-t border-[#2d124d] backdrop-blur-md z-30 flex items-center justify-around px-2">
          {navItems.slice(0, 5).map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
              key={item.href}
              href={item.href}
              onClick={() => setIsSidebarOpen(false)}
              className={`flex flex-col items-center justify-center flex-1 py-1 text-center ${
                  isActive ? 'text-[#a855f7] font-bold' : 'text-gray-400'
                }`}
              >
                <span className="text-xl mb-0.5">{item.icon}</span>
                <span className="text-[10px] tracking-tight">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
