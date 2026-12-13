'use client';
// Backup do banco no painel do master: baixar, salvar no Google Drive e mandar por e-mail.
import React, { useEffect, useState } from 'react';

type Registro = { origem: string; tamanho_bytes: number | null; total_linhas: number | null; ok: boolean; detalhe: string | null; criado_em: string };
type Status = { automatico: boolean; hora: number; email_destino: string; ultimos: Registro[] };

const ORIGEM: Record<string, string> = { automatico: 'Automático (e-mail)', download: 'Baixado no painel', email_manual: 'E-mail enviado agora' };
const mb = (b: number | null) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : '—');
const DRIVE = 'https://drive.google.com/drive/my-drive';

export default function BackupPainel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState<'' | 'gerar' | 'email'>('');
  const [msg, setMsg] = useState('');
  const token = typeof window !== 'undefined' ? localStorage.getItem('mt_token') : null;
  const h = { Authorization: `Bearer ${token}` };

  async function carregarStatus() {
    try {
      const r = await fetch('/api/admin/backup/status', { headers: h, cache: 'no-store' });
      if (r.ok) setStatus(await r.json());
    } catch { /* sem status, os botões continuam funcionando */ }
  }
  useEffect(() => { carregarStatus(); }, []);

  // 1º passo: gera o arquivo. O compartilhamento (Drive) precisa de um toque do usuário logo antes,
  // por isso o envio para o Drive é um segundo botão.
  async function gerar() {
    setOcupado('gerar'); setMsg(''); setArquivo(null);
    try {
      const r = await fetch('/api/admin/backup/baixar', { headers: h, cache: 'no-store' });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setMsg(`❌ ${d.detail || `Não foi possível gerar o backup (erro ${r.status}).`}`); return;
      }
      const nome = r.headers.get('X-Backup-Nome') || `backup-mentoria-tego-${new Date().toISOString().slice(0, 10)}.json.gz`;
      const f = new File([await r.blob()], nome, { type: 'application/gzip' });
      setArquivo(f);
      setMsg(`✅ Backup pronto (${mb(f.size)}). Agora escolha onde salvar.`);
      carregarStatus();
    } catch { setMsg('❌ Erro de conexão ao gerar o backup.'); }
    finally { setOcupado(''); }
  }

  function baixar() {
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo);
    const a = document.createElement('a');
    a.href = url; a.download = arquivo.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function salvarNoDrive() {
    if (!arquivo) return;
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    // celular/tablet: abre a folha de compartilhamento, onde aparece o app do Google Drive
    if (nav.share && nav.canShare?.({ files: [arquivo] })) {
      try {
        await nav.share({ files: [arquivo], title: arquivo.name });
        setMsg('✅ Arquivo enviado. Se escolheu o Google Drive, confira a pasta Meu Drive.');
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;   // a pessoa fechou a janela
      }
    }
    // computador: baixa o arquivo e abre o Drive para arrastar
    baixar();
    window.open(DRIVE, '_blank', 'noopener');
    setMsg('✅ Arquivo baixado e Google Drive aberto em outra aba: arraste o arquivo da pasta Downloads para o Drive (ou use Novo → Upload de arquivo).');
  }

  async function enviarEmail() {
    setOcupado('email'); setMsg('');
    try {
      const r = await fetch('/api/admin/backup/enviar-email', { method: 'POST', headers: h });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? `✅ Backup enviado para ${d.para} (${mb(d.tamanho_bytes)}).` : `❌ ${d.detail || 'O envio falhou.'}`);
      carregarStatus();
    } catch { setMsg('❌ Erro de conexão.'); }
    finally { setOcupado(''); }
  }

  const btn = (cor: string, ativo = true): React.CSSProperties => ({
    padding: '.6rem 1rem', borderRadius: '.5rem', fontWeight: 600, fontSize: '.85rem', border: 'none',
    cursor: ativo ? 'pointer' : 'default', background: ativo ? cor : '#e5e7eb', color: ativo ? '#fff' : '#9ca3af',
  });
  const ultimoAuto = status?.ultimos.find((u) => u.origem === 'automatico' && u.ok);

  return (
    <div style={{ background: '#fff', border: '1px solid #e8e8f0', borderRadius: '1rem', padding: '1.25rem', marginBottom: '1.25rem' }}>
      <h2 style={{ margin: '0 0 .3rem', fontSize: '1rem', fontWeight: 700 }}>💾 Backup do banco de dados</h2>
      <p style={{ margin: '0 0 .9rem', fontSize: '.82rem', color: '#666' }}>
        {status?.automatico
          ? <>Cópia automática todo dia às {String(status.hora).padStart(2, '0')}h, enviada por e-mail para <b>{status.email_destino}</b>.
              {' '}Última: {ultimoAuto ? new Date(ultimoAuto.criado_em).toLocaleString('pt-BR') : 'ainda não saiu'}.</>
          : 'A cópia automática por e-mail está desligada.'}
      </p>

      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        <button onClick={gerar} disabled={!!ocupado} style={btn('#7c3aed', !ocupado)}>
          {ocupado === 'gerar' ? '⏳ Gerando…' : arquivo ? '🔄 Gerar de novo' : '📦 Gerar backup agora'}
        </button>
        <button onClick={salvarNoDrive} disabled={!arquivo} style={btn('#1a73e8', !!arquivo)}>☁️ Salvar no Google Drive</button>
        <button onClick={baixar} disabled={!arquivo} style={btn('#16a34a', !!arquivo)}>⬇️ Baixar no aparelho</button>
        <button onClick={enviarEmail} disabled={!!ocupado} style={btn('#c73b82', !ocupado)}>
          {ocupado === 'email' ? '⏳ Enviando…' : '✉️ Enviar por e-mail agora'}
        </button>
      </div>

      {msg && <p style={{ margin: '.75rem 0 0', fontSize: '.83rem', color: msg.startsWith('✅') ? '#16a34a' : '#c0392b' }}>{msg}</p>}

      <p style={{ margin: '.75rem 0 0', fontSize: '.75rem', color: '#999' }}>
        O arquivo tem os dados de todos os usuários (inclusive pessoais): guarde só em conta sua e não compartilhe.
      </p>

      {status && status.ultimos.length > 0 && (
        <details style={{ marginTop: '.6rem' }}>
          <summary style={{ fontSize: '.8rem', color: '#555', cursor: 'pointer' }}>Últimos backups</summary>
          <ul style={{ margin: '.4rem 0 0', paddingLeft: '1rem', fontSize: '.78rem', color: '#555' }}>
            {status.ultimos.map((u, i) => (
              <li key={i}>
                {u.ok ? '✅' : '❌'} {new Date(u.criado_em).toLocaleString('pt-BR')} · {ORIGEM[u.origem] || u.origem} · {mb(u.tamanho_bytes)}
                {!u.ok && u.detalhe ? ` · ${u.detalhe}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
