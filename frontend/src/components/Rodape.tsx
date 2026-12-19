import React from 'react';

export const SLOGAN = 'Use seu tempo a seu favor';

/** Rodapé único do sistema. A versão é o commit publicado (muda sozinha a cada deploy). */
export default function Rodape({ style }: { style?: React.CSSProperties }) {
  return (
    <footer style={{
      textAlign: 'center', fontSize: '.7rem', color: 'var(--muted, #767676)', lineHeight: 1.8, ...style,
    }}>
      <strong>APROVA_TEGO — {SLOGAN}</strong><br />
      Ideia e Criação: HarrisonCosta@2026 ·{' '}
      Estamos em evolução: críticas e dúvidas:{' '}
      <a href="mailto:mh.cuidarsaude@gmail.com" style={{ color: 'inherit', textDecoration: 'underline' }}>
        mh.cuidarsaude@gmail.com
      </a>
      <br />Colaboração: Dra. Mayara Miranda / Dra. Mila Herrera
      <br />versão {process.env.NEXT_PUBLIC_VERSAO}
    </footer>
  );
}
