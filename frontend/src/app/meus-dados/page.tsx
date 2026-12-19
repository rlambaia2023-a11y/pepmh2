"use client";

import { useEffect, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";
import { LogoMagenta } from "@/components/Marca";
import { Creditos } from "@/components/Rodape";
import { useDados } from "@/lib/dados";
import { ativarBiometria, credencialLocal, esquecerCredencialLocal, temBiometriaNoAparelho } from "@/lib/biometria";
import { dataBR } from "@/lib/datas";
import { guardarToken } from "@/lib/sessao";
import { apiDelete, apiPatch, apiPost } from "@/lib/tego-api";

type Biometria = { id: string; credential_id: string; aparelho: string; criada_em: string };
type Perfil = { id: string; nome: string; email: string; role: string; email_fixo: boolean; biometrias: Biometria[] };
type Aviso = { ok: boolean; texto: string } | null;

const PERFIL: Record<string, string> = { admin: "Administrador", professor: "Profissional", mentor: "Mentor", aluno: "Aluno" };
const campo: React.CSSProperties = { width: "100%", padding: ".6rem .8rem", border: "1px solid var(--line)", borderRadius: 8, fontSize: ".95rem", boxSizing: "border-box" };
const rotulo: React.CSSProperties = { display: "block", fontSize: ".82rem", fontWeight: 600, marginBottom: 4 };
const texto: React.CSSProperties = { margin: "0 0 12px", fontSize: ".86rem", color: "var(--ink-2)", lineHeight: 1.5 };
const erroDe = (e: unknown) => ({ ok: false, texto: e instanceof Error ? e.message : "Erro de conexão. Tente de novo." });

function Mensagem({ aviso }: { aviso: Aviso }) {
  if (!aviso) return null;
  return (
    <div role={aviso.ok ? "status" : "alert"} style={{
      marginTop: 12, padding: ".55rem .8rem", borderRadius: 8, fontSize: ".85rem",
      background: aviso.ok ? "var(--ok-50)" : "var(--bad-50)", color: aviso.ok ? "var(--ok)" : "var(--bad)",
    }}>{aviso.texto}</div>
  );
}

/** O menu e o topo leem o nome do que ficou gravado no login. */
function atualizarLogin(mudou: { nome?: string; email?: string }) {
  try {
    const u = JSON.parse(localStorage.getItem("mt_user") || "null");
    if (u) localStorage.setItem("mt_user", JSON.stringify({ ...u, ...mudou }));
    window.dispatchEvent(new Event("mt-user"));
  } catch { /* sem armazenamento */ }
}

export default function MeusDadosPage() {
  const { dados: perfil, erro, carregando, recarregar: carregar } = useDados<Perfil>("/api/meus-dados/perfil");

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <div className="pagehead">
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem" }}>Meus dados</h1>
          <p style={{ margin: "2px 0 0", color: "var(--ink-2)", fontSize: ".85rem" }}>Seu nome, e-mail, senha e acesso por biometria</p>
        </div>
      </div>
      {erro && <div role="alert" className="card" style={{ background: "var(--bad-50)", borderColor: "var(--bad)", color: "var(--bad)" }}>{erro}</div>}
      {carregando && <Esqueleto linhas={6} />}
      {perfil && (<>
        <Nome perfil={perfil} onMudou={carregar} />
        <Email perfil={perfil} onMudou={carregar} />
        <Senha email={perfil.email} />
        <Biometrias perfil={perfil} onMudou={carregar} />
      </>)}
      <div className="card" style={{ fontSize: ".82rem", color: "var(--ink-2)", lineHeight: 1.7 }}>
        <h3 style={{ margin: "0 0 4px", color: "var(--ink)" }}>Sobre o APROVA_TEGO</h3>
        <LogoMagenta largura={280} style={{ margin: "8px 0 10px" }} />
        <Creditos />
      </div>
    </div>
  );
}

function Nome({ perfil, onMudou }: { perfil: Perfil; onMudou: () => Promise<void> }) {
  const [nome, setNome] = useState(perfil.nome);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setEnviando(true); setAviso(null);
    try {
      const r = await apiPatch<{ nome: string; mensagem: string }>("/api/meus-dados/perfil", { nome });
      setNome(r.nome); atualizarLogin({ nome: r.nome }); await onMudou();
      setAviso({ ok: true, texto: r.mensagem });
    } catch (x) { setAviso(erroDe(x)); } finally { setEnviando(false); }
  }

  return (
    <form className="card" onSubmit={salvar}>
      <h3 style={{ margin: "0 0 4px" }}>Nome</h3>
      <p style={texto}>Perfil: <strong>{PERFIL[perfil.role] ?? perfil.role}</strong>. Só o administrador muda o perfil.</p>
      <label htmlFor="md-nome" style={rotulo}>Nome completo</label>
      <input id="md-nome" value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={200} autoComplete="name" style={campo} />
      <button className="btn primary" style={{ marginTop: 12 }} disabled={enviando || nome.trim().length < 2 || nome.trim() === perfil.nome}>
        {enviando ? "Salvando…" : "Salvar nome"}
      </button>
      <Mensagem aviso={aviso} />
    </form>
  );
}

function Email({ perfil, onMudou }: { perfil: Perfil; onMudou: () => Promise<void> }) {
  const [etapa, setEtapa] = useState<"ver" | "pedir" | "codigo">("ver");
  const [novo, setNovo] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);

  function voltar() { setEtapa("ver"); setNovo(""); setSenha(""); setCodigo(""); setAviso(null); }

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setEnviando(true); setAviso(null);
    try {
      if (etapa === "pedir") {
        const r = await apiPost<{ email: string; mensagem: string }>("/api/meus-dados/email/codigo", { email: novo, senha_atual: senha });
        setNovo(r.email); setSenha(""); setEtapa("codigo");
        setAviso({ ok: true, texto: `${r.mensagem} Confira também o spam.` });
      } else {
        const r = await apiPost<{ email: string; mensagem: string }>("/api/meus-dados/email/confirmar", { email: novo, codigo });
        atualizarLogin({ email: r.email }); await onMudou(); voltar();
        setAviso({ ok: true, texto: r.mensagem });
      }
    } catch (x) { setAviso(erroDe(x)); } finally { setEnviando(false); }
  }

  return (
    <form className="card" onSubmit={enviar}>
      <h3 style={{ margin: "0 0 4px" }}>E-mail de acesso</h3>
      <p style={{ margin: "0 0 10px", fontWeight: 600, overflowWrap: "anywhere" }}>{perfil.email}</p>
      {perfil.email_fixo && <p style={{ ...texto, margin: 0 }}>Este é o e-mail da conta Master e não pode ser trocado por aqui.</p>}
      {!perfil.email_fixo && etapa === "ver" && (
        <button type="button" className="btn" onClick={() => { setAviso(null); setEtapa("pedir"); }}>Trocar e-mail</button>
      )}
      {etapa === "pedir" && (<>
        <p style={texto}>Enviaremos um código ao endereço novo. O e-mail só muda depois que você digitar o código.</p>
        <label htmlFor="md-email" style={rotulo}>Novo e-mail</label>
        <input id="md-email" type="email" required autoFocus value={novo} onChange={(e) => setNovo(e.target.value)} autoComplete="email" style={{ ...campo, marginBottom: 10 }} />
        <label htmlFor="md-email-senha" style={rotulo}>Sua senha atual</label>
        <input id="md-email-senha" type="password" required value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" style={campo} />
      </>)}
      {etapa === "codigo" && (<>
        <label htmlFor="md-codigo" style={rotulo}>Código enviado para {novo}</label>
        <input id="md-codigo" required autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric" autoComplete="one-time-code" placeholder="000000" style={{ ...campo, maxWidth: 180, letterSpacing: ".3em", fontSize: "1.2rem" }} />
      </>)}
      {etapa !== "ver" && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={enviando || (etapa === "codigo" && codigo.length !== 6)}>
            {enviando ? "Aguarde…" : etapa === "pedir" ? "Enviar código" : "Confirmar e trocar"}
          </button>
          <button type="button" className="btn" onClick={voltar}>Cancelar</button>
        </div>
      )}
      <Mensagem aviso={aviso} />
    </form>
  );
}

function Senha({ email }: { email: string }) {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [repete, setRepete] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);

  async function trocar(e: React.FormEvent) {
    e.preventDefault(); setAviso(null);
    if (nova !== repete) { setAviso({ ok: false, texto: "A confirmação está diferente da nova senha." }); return; }
    setEnviando(true);
    try {
      const r = await apiPost<{ mensagem: string; access_token?: string }>("/api/meus-dados/senha", { senha_atual: atual, nova_senha: nova });
      if (r.access_token) guardarToken(r.access_token);
      setAtual(""); setNova(""); setRepete(""); setAviso({ ok: true, texto: r.mensagem });
    } catch (x) { setAviso(erroDe(x)); } finally { setEnviando(false); }
  }

  const tipo = mostrar ? "text" : "password";
  return (
    <form className="card" onSubmit={trocar}>
      <h3 style={{ margin: "0 0 10px" }}>Trocar senha</h3>
      <input type="text" name="username" value={email} readOnly autoComplete="username" hidden />
      <label htmlFor="md-atual" style={rotulo}>Senha atual</label>
      <input id="md-atual" type={tipo} required value={atual} onChange={(e) => setAtual(e.target.value)} autoComplete="current-password" style={{ ...campo, marginBottom: 10 }} />
      <label htmlFor="md-nova" style={rotulo}>Nova senha (mínimo 6 caracteres)</label>
      <input id="md-nova" type={tipo} required minLength={6} maxLength={200} value={nova} onChange={(e) => setNova(e.target.value)} autoComplete="new-password" style={{ ...campo, marginBottom: 10 }} />
      <label htmlFor="md-repete" style={rotulo}>Repita a nova senha</label>
      <input id="md-repete" type={tipo} required value={repete} onChange={(e) => setRepete(e.target.value)} autoComplete="new-password" style={campo} />
      <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0 0", fontSize: ".85rem" }}>
        <input type="checkbox" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} /> Mostrar senhas
      </label>
      <button className="btn primary" style={{ marginTop: 12 }} disabled={enviando || !atual || !nova || !repete}>
        {enviando ? "Trocando…" : "Trocar senha"}
      </button>
      <Mensagem aviso={aviso} />
    </form>
  );
}

function Biometrias({ perfil, onMudou }: { perfil: Perfil; onMudou: () => Promise<void> }) {
  const [suporta, setSuporta] = useState<boolean | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setLocal(credencialLocal()); temBiometriaNoAparelho().then(setSuporta); }, []);

  const aqui = perfil.biometrias.find((b) => b.credential_id === local);
  const outros = perfil.biometrias.filter((b) => b !== aqui);

  async function ativar() {
    setEnviando(true); setAviso(null);
    const r = await ativarBiometria(localStorage.getItem("mt_token") ?? "");
    if (r.ok) { setLocal(credencialLocal()); await onMudou(); }
    setAviso(r.ok ? { ok: true, texto: "Pronto! No próximo acesso, toque em “Entrar com Face ID ou digital”." }
      : { ok: false, texto: r.error || "Não foi possível ativar." });
    setEnviando(false);
  }

  async function desativar(b: Biometria) {
    const deste = b === aqui;
    setEnviando(true); setAviso(null);
    try {
      await apiDelete(`/api/meus-dados/biometrias/${b.id}`);
      if (deste) { esquecerCredencialLocal(); setLocal(null); }
      await onMudou();
      setAviso({ ok: true, texto: deste ? "Biometria desativada neste aparelho. Entre com e-mail e senha." : `Biometria desativada em ${b.aparelho}.` });
    } catch (x) { setAviso(erroDe(x)); } finally { setEnviando(false); }
  }

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>Face ID ou digital neste aparelho</h3>
      <p style={texto}>
        {aqui ? <><strong style={{ color: "var(--ok)" }}>Ativado.</strong> Você entra neste aparelho sem digitar a senha.</>
          : suporta === false ? "Este aparelho ou navegador não oferece Face ID nem leitor de digital."
          : <><strong>Desativado.</strong> Ative para entrar sem digitar a senha. Ela continua valendo.</>}
      </p>
      {aqui ? (
        <button type="button" className="btn danger" disabled={enviando} onClick={() => desativar(aqui)}>{enviando ? "Aguarde…" : "Desativar neste aparelho"}</button>
      ) : suporta && (
        <button type="button" className="btn primary" disabled={enviando} onClick={ativar}>{enviando ? "Aguardando o aparelho…" : "Ativar neste aparelho"}</button>
      )}
      {outros.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={rotulo}>{aqui ? "Outros aparelhos ativados" : "Aparelhos ativados"}</div>
          {outros.map((b) => (
            <div key={b.id} className="row between" style={{ borderTop: "1px solid var(--line)", padding: "8px 0", fontSize: ".86rem" }}>
              <span>{b.aparelho}, desde {dataBR(b.criada_em)}</span>
              <button type="button" className="btn sm danger" disabled={enviando} onClick={() => desativar(b)}>Desativar</button>
            </div>
          ))}
        </div>
      )}
      <Mensagem aviso={aviso} />
    </div>
  );
}
