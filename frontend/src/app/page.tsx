import Link from "next/link";
import Greeting from "@/components/Greeting";
import InicioPainel from "@/components/InicioPainel";
import SoClinico from "@/components/SoClinico";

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

export default function Home() {
  return (
    <>
      {/* ── Saudação ── */}
      <Greeting />

      {/* ── Ações rápidas (6 cards iguais ao original) ── */}
      <div className="dash-actions">
        <SoClinico>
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
        </SoClinico>
        <ActionBtn href="/tego" label="Prep. TEGO">
          <Ic><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></Ic>
        </ActionBtn>
      </div>

      <InicioPainel />
    </>
  );
}
