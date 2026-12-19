import React from 'react';
import Image from 'next/image';

// Logo oficial (aprovada em 19/12/2026). Os PNG têm margem grande em volta: aqui só se recorta na tela, sem mexer no arquivo.
const ALT = 'APROVA_TEGO — Use seu tempo a seu favor';

/** Cartão de login e telas claras. Já traz nome e slogan: não repetir em texto. */
export function LogoBranca() {
  return (
    <span style={{ display: 'block', position: 'relative', width: '100%', aspectRatio: '1500 / 420', overflow: 'hidden' }}>
      {/* brightness: o fundo do arquivo é #fdfdfd; assim ele some no cartão branco */}
      <Image src="/assets/logo-aprova-tego-fundo-branco.png" alt={ALT} width={1792} height={1024} priority sizes="480px"
        style={{ position: 'absolute', width: '119.5%', maxWidth: 'none', height: 'auto', left: '-9.75%', top: '50%', transform: 'translateY(-50%)', filter: 'brightness(1.01)' }} />
    </span>
  );
}

/** Rodapés e faixas de fundo magenta ou escuro. */
export function LogoMagenta({ largura, style }: { largura: number; style?: React.CSSProperties }) {
  return (
    <span style={{ display: 'block', position: 'relative', width: largura, maxWidth: '100%', aspectRatio: '1600 / 520', overflow: 'hidden', borderRadius: 10, ...style }}>
      <Image src="/assets/logo-aprova-tego-fundo-magenta.png" alt={ALT} width={1792} height={1024} sizes={`${Math.round(largura * 1.12)}px`}
        style={{ position: 'absolute', width: '112%', maxWidth: 'none', height: 'auto', left: '-6%', top: '50%', transform: 'translateY(-50%)' }} />
    </span>
  );
}

/** Símbolo do topo e do menu, ao lado do nome escrito. */
export function MarcaIcone({ className }: { className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      <Image src="/assets/icone-aprova-tego-magenta.png" alt="" width={1024} height={1024} priority sizes="48px" />
    </span>
  );
}
