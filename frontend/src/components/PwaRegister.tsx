'use client';
import { useEffect } from 'react';

const VERSAO = process.env.NEXT_PUBLIC_VERSAO;

// Se o servidor já tem uma versão mais nova que a do aparelho: limpa o cache do app e recarrega.
async function conferirVersao() {
  if (!VERSAO || VERSAO === 'local') return;
  try {
    const r = await fetch(`/api/versao?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { versao } = await r.json();
    if (!versao || versao === 'local' || versao === VERSAO) return;
    const chave = `mt_atualizado_${versao}`;
    if (sessionStorage.getItem(chave)) return;          // já tentou uma vez: não entra em loop
    sessionStorage.setItem(chave, '1');
    if ('caches' in window) {
      const nomes = await caches.keys();
      await Promise.all(nomes.map((n) => caches.delete(n)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((g) => g.update().catch(() => undefined)));
    }
    window.location.reload();
  } catch { /* sem internet: segue com a versão que tem */ }
}

export default function PwaRegister() {
  useEffect(() => {
    conferirVersao();
    // app instalado no celular volta do segundo plano sem recarregar: confere de novo
    const aoVoltar = () => { if (document.visibilityState === 'visible') conferirVersao(); };
    document.addEventListener('visibilitychange', aoVoltar);

    if (!('serviceWorker' in navigator)) return () => document.removeEventListener('visibilitychange', aoVoltar);
    // Quando um service worker novo assume, recarrega uma vez para pegar a versão publicada
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recarregou) return;
      recarregou = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => { /* silently ignore in dev */ });
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, []);
  return null;
}
