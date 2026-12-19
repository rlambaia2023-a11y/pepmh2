"use client";

interface Props { pagina: number; paginas: number; total: number; de: number; ate: number; onPagina: (p: number) => void }

export function Paginacao({ pagina, paginas, total, de, ate, onPagina }: Props) {
  if (total === 0) return null;
  return (
    <nav aria-label="Páginas da lista" className="row between" style={{ marginTop: 12, fontSize: ".82rem", color: "var(--ink-2)" }}>
      <span aria-live="polite">Mostrando {de} a {ate} de {total}</span>
      {paginas > 1 && (
        <span className="row">
          <button type="button" className="btn sm" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {paginas}</span>
          <button type="button" className="btn sm" disabled={pagina >= paginas} onClick={() => onPagina(pagina + 1)}>Próxima</button>
        </span>
      )}
    </nav>
  );
}
