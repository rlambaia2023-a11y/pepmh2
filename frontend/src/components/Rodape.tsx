import React from 'react';
import { LogoMagenta } from './Marca';

export const SLOGAN = 'Use seu tempo a seu favor';
export const CONTATO = 'mh.cuidarsaude@gmail.com';
/** Commit publicado (muda sozinho a cada deploy). Aparece no pé do menu e em Meus dados. */
export const VERSAO = process.env.NEXT_PUBLIC_VERSAO;

const link: React.CSSProperties = { color: 'inherit', textDecoration: 'underline' };

/** Créditos completos: só em Meus dados, para não repetir em toda tela. */
export function Creditos() {
  return (
    <>
      Ideia e Criação: HarrisonCosta@2026<br />
      Colaboração: Dra. Mayara Miranda / Dra. Mila Herrera<br />
      Estamos em evolução. Críticas e dúvidas: <a href={`mailto:${CONTATO}`} style={link}>{CONTATO}</a><br />
      Versão {VERSAO}
    </>
  );
}

/** Rodapé curto das telas sem menu (login e sala da teleconsulta). */
export default function Rodape({ style }: { style?: React.CSSProperties }) {
  return (
    <footer style={{ textAlign: 'center', fontSize: '.72rem', color: 'var(--ink-2)', lineHeight: 1.6, ...style }}>
      <LogoMagenta largura={150} style={{ margin: '0 auto .4rem' }} />
      <a href={`mailto:${CONTATO}`} style={link}>{CONTATO}</a>
    </footer>
  );
}
