import Link from "next/link";

export default function Home() {
  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Painel GO</h1>
          <p className="small muted" style={{ marginTop: 2 }}>
            Ginecologia &amp; Obstetrícia · PEPMH2
          </p>
        </div>
        <span className="ia-badge">
          <svg viewBox="0 0 24 24" style={{ width:14, height:14, stroke:'currentColor', fill:'none', strokeWidth:2, strokeLinecap:'round', strokeLinejoin:'round' }}>
            <circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
          </svg>
          IA clínica ativa
        </span>
      </div>

      {/* Acesso rápido */}
      <div className="quick" style={{ marginBottom: 20 }}>
        <Link href="/prontuario">
          <svg viewBox="0 0 24 24" className="icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          Prontuário + IA
        </Link>
        <Link href="/pre-natal">
          <svg viewBox="0 0 24 24" className="icon"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
          Pré-natal
        </Link>
        <Link href="/tego">
          <svg viewBox="0 0 24 24" className="icon"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          Prep. TEGO
        </Link>
        <Link href="/agenda">
          <svg viewBox="0 0 24 24" className="icon"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          Agenda GO
        </Link>
        <Link href="/teleconsulta">
          <svg viewBox="0 0 24 24" className="icon"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          Teleconsulta
        </Link>
      </div>

      {/* KPI cards */}
      <div className="grid g4" style={{ marginBottom: 20 }}>
        <div className="card kpi">
          <div className="l">Módulos ativos</div>
          <div className="v">5</div>
        </div>
        <div className="card kpi">
          <div className="l">IA disponível</div>
          <div className="v" style={{ color: 'var(--ok)' }}>Sim</div>
        </div>
        <div className="card kpi">
          <div className="l">Backend</div>
          <div className="v" style={{ fontSize: '1rem', color: 'var(--brand)' }}>Railway</div>
        </div>
        <div className="card kpi">
          <div className="l">Versão</div>
          <div className="v" style={{ fontSize: '1.1rem' }}>2.0</div>
        </div>
      </div>

      {/* Info tip */}
      <div className="tip">
        <svg viewBox="0 0 24 24" style={{ width:22, height:22, stroke:'var(--brand)', fill:'none', strokeWidth:2, strokeLinecap:'round', strokeLinejoin:'round', flex:'none' }}>
          <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <div>
          <strong>PEPMH2</strong> — Sistema clínico especializado em Ginecologia &amp; Obstetrícia.
          IA com fallback tri-modo: <span className="pill" style={{fontSize:'.7rem'}}>Ollama</span>{' '}
          <span className="pill gray" style={{fontSize:'.7rem'}}>Vertex AI</span>{' '}
          <span className="pill gray" style={{fontSize:'.7rem'}}>Claude API</span>
        </div>
      </div>
    </>
  );
}
