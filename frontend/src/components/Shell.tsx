'use client';
import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

const NAV = [
  { href: '/', label: 'Início', icon: 'home', exact: true },
  { href: '/prontuario', label: 'Prontuário + IA', icon: 'file' },
  { href: '/pre-natal', label: 'Pré-natal', icon: 'heart' },
  { href: '/tego', label: 'Prep. TEGO', icon: 'book' },
  { href: '/agenda', label: 'Agenda GO', icon: 'cal' },
  { href: '/teleconsulta', label: 'Teleconsulta', icon: 'video' },
];

function Icon({ name }: { name: string }) {
  const icons: Record<string, React.JSX.Element> = {
    home: <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></>,
    heart: <><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></>,
    book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>,
    cal: <><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>,
    video: <><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></>,
    menu: <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>,
  };

  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  function isActive(href: string, exact?: boolean) {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <div className={menuOpen ? 'menu-open' : ''}>
      <header className="topbar">
        <button
          className="iconbtn only-m"
          onClick={() => setMenuOpen(v => !v)}
          aria-label="Menu"
        >
          <Icon name="menu" />
        </button>
        <Link href="/" className="logo">
          <span className="mark">GO</span>
          PEPMH2
        </Link>
        <span className="sp" />
        <span className="small hide-m" style={{ opacity: .75, fontWeight: 500 }}>
          Ginecologia &amp; Obstetrícia
        </span>
      </header>

      <div className="shell">
        <nav className="side">
          {NAV.map(item => (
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

          <div className="sep" />
          <div style={{ padding: '8px 12px 16px', fontSize: '.65rem', color: 'var(--muted, #888)', lineHeight: 1.7 }}>
            Ideia e Criação: HarrisonCosta@2026<br />
            Estamos em evolução: críticas e dúvidas:<br />
            <a href="mailto:mh.cuidarsaude@gmail.com" style={{ color: 'inherit', textDecoration: 'underline' }}>mh.cuidarsaude@gmail.com</a>
          </div>
        </nav>

        {menuOpen && (
          <button
            className="scrim"
            onClick={() => setMenuOpen(false)}
            aria-label="Fechar menu"
          />
        )}

        <main className="view">
          {children}
          <footer style={{
            marginTop: '2rem',
            padding: '1rem 0 1.5rem',
            borderTop: '1px solid var(--border, #e8e8ee)',
            textAlign: 'center',
            fontSize: '.7rem',
            color: 'var(--muted, #999)',
            lineHeight: 1.8,
          }}>
            Ideia e Criação: HarrisonCosta@2026 ·{' '}
            Estamos em evolução: críticas e dúvidas:{' '}
            <a href="mailto:mh.cuidarsaude@gmail.com" style={{ color: 'inherit', textDecoration: 'underline' }}>
              mh.cuidarsaude@gmail.com
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
