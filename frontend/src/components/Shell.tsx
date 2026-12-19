'use client';
import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import Rodape, { SLOGAN } from './Rodape';
import { ehClinico, ehRotaClinica } from '@/lib/perfis';

const NAV_BASE = [
  { href: '/', label: 'Início', icon: 'home', exact: true },
  { href: '/pacientes', label: 'Pacientes', icon: 'users' },
  { href: '/prontuario', label: 'Prontuário + IA', icon: 'file' },
  { href: '/pre-natal', label: 'Pré-natal', icon: 'heart' },
  { href: '/tego', label: 'Prep. TEGO', icon: 'book' },
  { href: '/mentoria', label: 'Mentoria', icon: 'video' },
  { href: '/historico', label: 'Histórico', icon: 'chart' },
  { href: '/agenda', label: 'Agenda GO', icon: 'cal' },
  { href: '/teleconsulta', label: 'Teleconsulta', icon: 'phone' },
];

function Icon({ name }: { name: string }) {
  const icons: Record<string, React.JSX.Element> = {
    home:  <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></>,
    file:  <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></>,
    heart: <><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></>,
    book:  <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>,
    video: <><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></>,
    cal:   <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>,
    phone: <><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 11.9a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L7.91 8.6a16 16 0 0 0 6 6l.94-1.06a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></>,
    chart: <><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></>,
    users: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
    user:  <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>,
    menu:  <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>,
    chat:  <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></>,
    admin: <><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 1 0-16 0"/><path d="M18 11l2 2 4-4"/></>,
    logout:<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></>,
  };
  return <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">{icons[name]}</svg>;
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState<{ nome: string; role: string } | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  // Fecha menu ao navegar (back/forward inclusive)
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  useEffect(() => {
    // Quem entrou antes desta versão tem o login só no aparelho: cria o cookie de sessão que os módulos usam
    try {
      const tok = localStorage.getItem('mt_token');
      if (tok && !document.cookie.split('; ').some(c => c.startsWith('mt_tok='))) {
        document.cookie = `mt_tok=${encodeURIComponent(tok)}; path=/; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`;
      }
    } catch { /* sem armazenamento */ }
  }, []);

  useEffect(() => {
    const ler = () => {
      try {
        const raw = localStorage.getItem('mt_user');
        if (raw) setUser(JSON.parse(raw));
        else setUser(null);
      } catch { setUser(null); }
    };
    ler();
    window.addEventListener('mt-user', ler);   // nome trocado em Meus dados
    return () => window.removeEventListener('mt-user', ler);
  }, [pathname]);

  function isActive(href: string, exact?: boolean) {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(href + '/');
  }

  function logout() {
    localStorage.removeItem('mt_token');
    localStorage.removeItem('mt_user');
    document.cookie = 'mt_auth2=; path=/; max-age=0; SameSite=Strict';
    document.cookie = 'mt_auth=; path=/; max-age=0; SameSite=Strict'; // limpa cookie antigo
    document.cookie = 'mt_tok=; path=/; max-age=0; SameSite=Strict';
    setUser(null);
    router.push('/login');
  }

  // Oculta shell na tela de login (layout limpo)
  // Sala da teleconsulta: a paciente não tem conta, então não vê o menu interno
  if (pathname === '/login' || pathname?.startsWith('/teleconsulta/sala/')) return <>{children}</>;

  const nav = [
    ...NAV_BASE.filter(i => ehClinico(user?.role) || !ehRotaClinica(i.href)),
    ...(user && ['admin', 'professor', 'mentor'].includes(user.role)
      ? [{ href: '/pergunte-ia', label: 'Pergunte à IA', icon: 'chat', exact: false }] : []),
    ...(user?.role === 'admin' ? [{ href: '/admin', label: 'Admin', icon: 'admin', exact: false }] : []),
    ...(user ? [{ href: '/meus-dados', label: 'Meus dados', icon: 'user', exact: false }] : []),
  ];

  return (
    <div className={menuOpen ? 'menu-open' : ''}>
      <header className="topbar">
        <button className="iconbtn only-m" onClick={() => setMenuOpen(v => !v)} aria-label="Menu">
          <Icon name="menu" />
        </button>
        <Link href="/" className="logo">
          <span className="mark">GO</span>
          <span className="logo-txt">
            APROVA_TEGO
            <small>{SLOGAN}</small>
          </span>
        </Link>
        <span className="sp" />
        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '.25rem' }}>
            <span className="small hide-m" style={{ opacity: .8, fontWeight: 600 }}>
              {user.nome.split(' ')[0]}
            </span>
            <button
              onClick={logout}
              title="Sair"
              className="iconbtn"
              aria-label="Sair"
            >
              <Icon name="logout" />
            </button>
          </div>
        )}
      </header>

      <div className="shell">
        <nav className="side">
          {/* Usuário logado */}
          {user && (
            <div style={{
              padding: '8px 12px 10px', borderBottom: '1px solid var(--border, #e8e8ee)', marginBottom: '4px',
            }}>
              <div style={{ fontSize: '.7rem', color: 'var(--muted, #888)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.5px' }}>
                {user.role === 'admin' ? '👑 Admin' : user.role === 'professor' ? '🩺 Profissional' : user.role === 'mentor' ? '🏅 Mentor' : '📚 Aluno'}
              </div>
              <div style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--fg, #1a1a2e)', marginTop: '.15rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.nome}
              </div>
            </div>
          )}

          {nav.map(item => (
            <Link
              key={item.href}
              href={item.href}
              className={isActive(item.href, item.exact) ? 'active' : ''}
              onClick={() => setMenuOpen(false)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}

          {/* Login / Logout */}
          {!user ? (
            <Link href="/login" className={isActive('/login') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
              <Icon name="logout" />
              <span>Entrar</span>
            </Link>
          ) : (
            <button
              onClick={() => { setMenuOpen(false); logout(); }}
              style={{
                display: 'flex', alignItems: 'center', gap: '.5rem',
                width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                padding: '10px 12px', color: 'var(--muted, #888)', fontSize: '.85rem',
                textAlign: 'left', borderRadius: '8px',
              }}
            >
              <Icon name="logout" />
              <span>Sair</span>
            </button>
          )}

          <div className="sep" />
          <div style={{ padding: '8px 12px 16px', fontSize: '.65rem', color: 'var(--muted, #888)', lineHeight: 1.7 }}>
            Ideia e Criação: HarrisonCosta@2026<br />
            Estamos em evolução: críticas e dúvidas:<br />
            <a href="mailto:mh.cuidarsaude@gmail.com" style={{ color: 'inherit', textDecoration: 'underline' }}>mh.cuidarsaude@gmail.com</a><br />
            Colaboração: Dra. Mayara Miranda / Dra. Mila Herrera
          </div>
        </nav>

        {menuOpen && (
          <button className="scrim" onClick={() => setMenuOpen(false)} aria-label="Fechar menu" />
        )}

        <main className="view">
          {user && !ehClinico(user.role) && ehRotaClinica(pathname) ? (
            <div style={{ maxWidth: 480, margin: '3rem auto', textAlign: 'center' }}>
              <h2 style={{ marginBottom: '.5rem' }}>Área clínica</h2>
              <p className="muted">Esta parte é só para profissionais. Seu perfil dá acesso ao TEGO, à mentoria e ao histórico.</p>
              <Link href="/" className="btn primary sm" style={{ marginTop: '1rem', display: 'inline-block' }}>Voltar ao início</Link>
            </div>
          ) : children}
          <Rodape style={{
            marginTop: '2rem', padding: '1rem 0 1.5rem', borderTop: '1px solid var(--border, #e8e8ee)',
          }} />
        </main>
      </div>
    </div>
  );
}
