import Link from "next/link";

/* SVG icon helper */
function Ic({ children, size = 22, cls = "" }: {
  children: React.ReactNode; size?: number; cls?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size} height={size}
      fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      className={cls}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/* Quick-action button */
function ActionBtn({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="action-btn">
      {children}
      <span>{label}</span>
    </Link>
  );
}

/* KPI card with colored left border */
function KpiCard({ label, value, sub, color = "" }: {
  label: string; value: React.ReactNode; sub?: string; color?: string;
}) {
  return (
    <div className={`kpi-card${color ? " " + color : ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="tiny muted" style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

export default function Home() {
  return (
    <>
      {/* ── Saudação ── */}
      <div className="greeting" suppressHydrationWarning>
        <h2 suppressHydrationWarning>Olá, Dra.</h2>
        <p className="greeting-sub" suppressHydrationWarning>
          MH Cuidar / MH CUIDAR+ · Ginecologia &amp; Obstetrícia
        </p>
      </div>

      {/* ── Ações rápidas (6 cards iguais ao original) ── */}
      <div className="dash-actions">
        <ActionBtn href="/agenda" label="Agendar paciente">
          <Ic><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></Ic>
        </ActionBtn>
        <ActionBtn href="/prontuario" label="Prescrever / SOAP">
          <Ic><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2z"/></Ic>
        </ActionBtn>
        <ActionBtn href="/prontuario" label="Abrir prontuário">
          <Ic><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></Ic>
        </ActionBtn>
        <ActionBtn href="/pre-natal" label="Pré-natal GO">
          <Ic><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></Ic>
        </ActionBtn>
        <ActionBtn href="/teleconsulta" label="Teleconsulta">
          <Ic><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></Ic>
        </ActionBtn>
        <ActionBtn href="/tego" label="Prep. TEGO">
          <Ic><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></Ic>
        </ActionBtn>
      </div>

      {/* ── Linha do meio: Próximo paciente (larga) + KPI 2×2 (estreita) ── */}
      <div className="dash-mid">
        {/* Próximo paciente */}
        <div className="card dash-next">
          <div className="section-title">
            Próximo paciente
            <Link href="/agenda">Ver agenda</Link>
          </div>
          <div className="dash-next-empty">
            {/* silhouette SVG igual ao original */}
            <svg viewBox="0 0 60 60" width={56} height={56} fill="none">
              <circle cx="30" cy="22" r="12" stroke="var(--brand-100)" strokeWidth="2.5"/>
              <path d="M6 54c0-13.255 10.745-24 24-24s24 10.745 24 24" stroke="var(--brand-100)" strokeWidth="2.5" strokeLinecap="round"/>
            </svg>
            <p className="muted small" style={{ margin: "10px 0 14px" }}>
              Nenhum próximo paciente para hoje.
            </p>
            <Link href="/agenda" className="btn primary sm">Agendar</Link>
          </div>
        </div>

        {/* KPI 2×2 — igual ao screenshot */}
        <div className="kpi-grid">
          <KpiCard label="Consultas hoje" value="0" sub="0 confirmadas" />
          <KpiCard label="IA clínica" value={<span style={{color:"var(--ok)"}}>Ativa</span>} sub="Gemini · Claude" color="ok" />
          <KpiCard label="Pré-natal ativos" value="—" sub="cadastre pacientes" color="accent" />
          <KpiCard label="TEGO questões" value="∞" sub="banco disponível" color="warn" />
        </div>
      </div>

      {/* ── Linha inferior: Agenda de hoje + Retornos próximos ── */}
      <div className="dash-bot">
        <div className="card">
          <div className="section-title">
            Agenda de hoje
            <Link href="/agenda">Ver agenda</Link>
          </div>
          <div className="dash-empty-msg">Agenda livre hoje.</div>
        </div>
        <div className="card">
          <div className="section-title">Retornos próximos</div>
          <div className="dash-empty-msg">Nenhum retorno nos próximos 7 dias.</div>
        </div>
      </div>
    </>
  );
}
