// Perfis do sistema. A trava de verdade fica no servidor (require_clinico); aqui é só o que a tela mostra.

export const ROLES_CLINICOS = ["admin", "professor"];

/** Telas com dado de paciente. A sala da teleconsulta é aberta à paciente pelo link, sem login. */
export const ROTAS_CLINICAS = ["/pacientes", "/prontuario", "/pre-natal", "/agenda", "/teleconsulta"];

export const ehClinico = (role?: string | null) => !!role && ROLES_CLINICOS.includes(role);

export const ehRotaClinica = (path: string) =>
  !path.startsWith("/teleconsulta/sala") && ROTAS_CLINICAS.some((r) => path === r || path.startsWith(r + "/"));

export function perfilLocal(): string | null {
  try {
    return JSON.parse(localStorage.getItem("mt_user") || "null")?.role ?? null;
  } catch {
    return null;
  }
}
