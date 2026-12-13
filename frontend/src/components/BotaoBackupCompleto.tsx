'use client';
// Botão do administrador: monta o backup completo do sistema (.zip) e guarda no computador.
// Chrome/Edge no computador: abre a janela "Salvar como" para escolher a pasta.
// Outros navegadores: baixa direto para a pasta Downloads.
import React, { useState } from 'react';

type Props = { onMsg: (m: string) => void };
type JanelaSalvar = { showSaveFilePicker?: (o: unknown) => Promise<{ createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }>; name: string }> };

const mb = (b: number | null) => (!b ? '—' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export default function BotaoBackupCompleto({ onMsg }: Props) {
  const [ocupado, setOcupado] = useState(false);

  async function fazerBackup() {
    const agora = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const sugerido = `backup-completo-mentoria-tego-${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}-${p(agora.getHours())}${p(agora.getMinutes())}.zip`;

    // a janela de "Salvar como" precisa abrir logo no clique, antes de baixar
    let destino: Awaited<ReturnType<NonNullable<JanelaSalvar['showSaveFilePicker']>>> | null = null;
    const w = window as unknown as JanelaSalvar;
    if (w.showSaveFilePicker) {
      try {
        destino = await w.showSaveFilePicker({
          suggestedName: sugerido,
          types: [{ description: 'Backup completo (.zip)', accept: { 'application/zip': ['.zip'] } }],
        });
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;   // fechou a janela: não faz nada
        destino = null;                                                       // sem permissão: cai no download comum
      }
    }

    setOcupado(true);
    onMsg('⏳ Montando o backup completo do sistema… isso leva alguns segundos.');
    try {
      const token = localStorage.getItem('mt_token');
      const r = await fetch('/api/admin/backup/completo', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        onMsg(`❌ ${d.detail || `Não foi possível gerar o backup (erro ${r.status}).`}`);
        return;
      }
      const blob = await r.blob();
      const nome = r.headers.get('X-Backup-Nome') || sugerido;
      if (destino) {
        const arq = await destino.createWritable();
        await arq.write(blob);
        await arq.close();
        onMsg(`✅ Backup completo salvo no computador: ${destino.name} (${mb(blob.size)}).`);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        onMsg(`✅ Backup completo baixado: ${nome} (${mb(blob.size)}). Ele está na pasta Downloads do computador.`);
      }
    } catch {
      onMsg('❌ A conexão caiu enquanto o backup era montado. Tente de novo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <button
      onClick={fazerBackup}
      disabled={ocupado}
      title="Monta um .zip com todos os dados do sistema e salva no computador"
      style={{
        padding: '.5rem 1rem', borderRadius: '.5rem', fontWeight: 700, fontSize: '.85rem', border: 'none',
        cursor: ocupado ? 'wait' : 'pointer', background: ocupado ? '#9ca3af' : '#1a1a2e', color: '#fff',
      }}
    >
      {ocupado ? '⏳ Fazendo backup…' : '💾 Backup completo'}
    </button>
  );
}
