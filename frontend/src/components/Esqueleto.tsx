import React from "react";

/** Lugar reservado enquanto os dados chegam. Único jeito de mostrar carregamento de tela no sistema. */
export function Esqueleto({ linhas = 3, cartoes = 0, escuro = false, texto = "Carregando" }: {
  linhas?: number; cartoes?: number; escuro?: boolean; texto?: string;
}) {
  return (
    <div role="status" aria-busy="true" aria-label={texto} className={`esq${escuro ? " escuro" : ""}`}>
      {cartoes > 0 && <div className="esq-cartoes">{Array.from({ length: cartoes }, (_, i) => <i key={i} />)}</div>}
      {Array.from({ length: linhas }, (_, i) => <i key={i} className="esq-linha" />)}
    </div>
  );
}
