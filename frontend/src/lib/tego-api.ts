// Chamadas autenticadas ao backend: sempre enviam o token de login e devolvem erro legível.

export class TegoApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Avisa quem guarda dados (lib/dados.ts) que algo mudou no servidor
let gravou: () => void = () => {};
export const aoGravar = (f: () => void) => { gravou = f; };

async function apiCall<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("mt_token") : null;
  const res = await fetch(url, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  }).finally(() => { if (method !== "GET") gravou(); });

  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }

  if (res.status === 401) {
    throw new TegoApiError("Sua sessão expirou. Saia e entre de novo para continuar.", 401);
  }
  if (res.status === 403) {
    throw new TegoApiError(typeof data.detail === "string" ? data.detail : "Acesso não permitido.", 403);
  }
  if (!res.ok) {
    // Ao salvar, a mensagem do servidor já diz o que houve ("CPF inválido...")
    if (method !== "GET" && typeof data.detail === "string") throw new TegoApiError(data.detail, res.status);
    const detalhe = typeof data.detail === "string" ? data.detail : `Erro ${res.status}`;
    throw new TegoApiError(`Não foi possível carregar: ${detalhe}`, res.status);
  }
  return data as T;
}

export const tegoPost = <T = Record<string, unknown>>(path: string, body: unknown) =>
  apiCall<T>("POST", `/api/tego/${path}`, body);
export const tegoGet = <T = Record<string, unknown>>(path: string) => apiCall<T>("GET", `/api/tego/${path}`);

export const apiGet = <T = Record<string, unknown>>(url: string) => apiCall<T>("GET", url);
export const apiPost = <T = Record<string, unknown>>(url: string, body: unknown) => apiCall<T>("POST", url, body);
export const apiPatch = <T = Record<string, unknown>>(url: string, body: unknown) => apiCall<T>("PATCH", url, body);
export const apiDelete = <T = Record<string, unknown>>(url: string) => apiCall<T>("DELETE", url);
