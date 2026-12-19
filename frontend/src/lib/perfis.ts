import { useSyncExternalStore } from "react";

// Perfis do sistema. A trava de verdade fica no servidor (require_clinico); aqui é só o que a tela mostra.

export const ROLES_CLINICOS = ["admin", "professor"];

/** Telas com dado de paciente. A sala da teleconsulta é aberta à paciente pelo link, sem login. */
export const ROTAS_CLINICAS = ["/pacientes", "/prontuario", "/pre-natal", "/agenda", "/teleconsulta"];

export const ehClinico = (role?: string | null) => !!role && ROLES_CLINICOS.includes(role);

export const ehRotaClinica = (path: string) =>
  !path.startsWith("/teleconsulta/sala") && ROTAS_CLINICAS.some((r) => path === r || path.startsWith(r + "/"));

const assinar = (f: () => void) => {
  window.addEventListener("mt-user", f);
  return () => window.removeEventListener("mt-user", f);
};

/** Perfil de quem está logado. null só até o navegador assumir a página na primeira abertura. */
export const usePerfil = () => useSyncExternalStore(assinar, () => perfilLocal() ?? "aluno", () => null);

export function perfilLocal(): string | null {
  try {
    return JSON.parse(localStorage.getItem("mt_user") || "null")?.role ?? null;
  } catch {
    return null;
  }
}
