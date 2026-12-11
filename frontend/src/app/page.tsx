import Link from "next/link";

function Ico({ d, extra }: { d: React.ReactNode; extra?: React.SVGProps<SVGSVGElement> }) {
  return (
    <svg viewBox="0 0 24 24" className="icon" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...extra}>
      {d}
    </svg>
  );
}

export default function Home() {
  const hoje = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long',
  });

  return (
    <>
      {/* Saudação */}
      <div className="greeting" style={{ marginBottom: 18 }} suppressHydrationWarning>
        <h2>Olá, Dra.</h2>
        <p className="sub" suppressHydrationWarning>
          {hoje} &middot; MH Cuidar / PEPMH2 &middot; Ginecologia &amp; Obstetrícia
        </p>
      </div>

      {/* Ações rápidas — 6 cards */}
      <div className="actions">
        <Link href="/agenda" className="action-btn">
          <Ico d={<><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>} />
          Agendar paciente
        </Link>
        <Link href="/prontuario" className="action-btn">
          <Ico d={<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></>} />
          Abrir prontuário
        </Link>
        <Link href="/pre-natal" className="action-btn">
          <Ico d={<><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></>} />
          Pré-natal
        </Link>
        <Link href="/tego" className="action-btn">
          <Ico d={<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></>} />
          Prep. TEGO
        </Link>
        <Link href="/teleconsulta" className="action-btn">
          <Ico d={<><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></>} />
          Teleconsulta
        </Link>
        <Link href="/prontuario" className="action-btn">
          <Ico d={<><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></>} />
          Notas clínicas
        </Link>
      </div>

      {/* Layout principal: coluna esquerda + KPIs */}
      <div className="dash-grid">
        {/* Próxima consulta */}
        <div className="card">
          <div className="section-title">
            Próxima consulta
            <Link href="/agenda">Ver agenda</Link>
          </div>
          <div className="empty" style={{ padding: '28px 16px' }}>
            <Ico
              d={<><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></>}
              extra={{ style: { width: 36, height: 36, color: 'var(--brand-100)', display: 'block', margin: '0 auto 8px' } }}
            />
            Nenhuma consulta agendada para hoje.
            <div style={{ marginTop: 12 }}>
              <Link href="/agenda" className="btn primary sm">Agendar</Link>
            </div>
          </div>
        </div>

        {/* KPI cards com borda lateral */}
        <div className="grid" style={{ gap: 10 }}>
          <div className="kpi-card">
            <div className="kpi">
              <div className="l">Consultas hoje</div>
              <div className="v">0</div>
              <div className="tiny muted">0 confirmadas</div>
            </div>
          </div>
          <div className="kpi-card ok">
            <div className="kpi">
              <div className="l">IA clínica</div>
              <div className="v" style={{ color: 'var(--ok)', fontSize: '1.1rem' }}>Ativa</div>
              <div className="tiny muted">Claude · Ollama fallback</div>
            </div>
          </div>
          <div className="kpi-card accent">
            <div className="kpi">
              <div className="l">Pré-natal ativos</div>
              <div className="v">—</div>
              <div className="tiny muted">cadastre pacientes</div>
            </div>
          </div>
          <div className="kpi-card warn">
            <div className="kpi">
              <div className="l">TEGO · questões</div>
              <div className="v">∞</div>
              <div className="tiny muted">banco disponível</div>
            </div>
          </div>
        </div>
      </div>

      {/* Agenda de hoje + Retornos */}
      <div className="dash-grid" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="section-title">
            Agenda de hoje
            <Link href="/agenda">Ver agenda</Link>
          </div>
          <div className="empty small" style={{ padding: '20px 0' }}>Agenda livre hoje.</div>
        </div>
        <div className="card">
          <div className="section-title">Retornos próximos</div>
          <div className="empty small" style={{ padding: '20px 0' }}>
            Nenhum retorno nos próximos 7 dias.
          </div>
        </div>
      </div>
    </>
  );
}
