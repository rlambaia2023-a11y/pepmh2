// Chamadas da área TEGO: sempre enviam o token de login e devolvem erro legível.

export class TegoApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function tegoPost<T = Record<string, unknown>>(path: string, body: unknown): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("mt_token") : null;
  const res = await fetch(`/api/tego/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* resposta sem JSON */
  }

  if (res.status === 401) {
    throw new TegoApiError("Sua sessão expirou. Saia e entre de novo para continuar.", 401);
  }
  if (!res.ok) {
    const detalhe = typeof data.detail === "string" ? data.detail : `Erro ${res.status}`;
    throw new TegoApiError(`Não foi possível carregar: ${detalhe}`, res.status);
  }
  return data as T;
}
