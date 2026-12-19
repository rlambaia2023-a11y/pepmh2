import React from "react";

/** Campo com rótulo sempre visível: o texto de exemplo some ao digitar, o rótulo não. */
export function Campo({ rotulo, escuro = false, className = "", style, children }: {
  rotulo: string; escuro?: boolean; className?: string; style?: React.CSSProperties; children: React.ReactNode;
}) {
  return (
    <label className={`campo${escuro ? " escuro" : ""} ${className}`} style={style}>
      <span>{rotulo}</span>
      {children}
    </label>
  );
}
