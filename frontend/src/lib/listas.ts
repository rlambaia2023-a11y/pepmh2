// Busca e paginação das listas de pessoas (Admin e Alunos).

export const POR_PAGINA = 10;

const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Cada palavra digitada precisa aparecer no nome ou no e-mail; acento e maiúscula não importam. */
export function buscarPessoas<T extends { nome: string; email: string }>(lista: T[], busca: string): T[] {
  const termos = simples(busca).split(/\s+/).filter(Boolean);
  return lista.filter((p) => {
    const alvo = simples(`${p.nome} ${p.email}`);
    return termos.every((t) => alvo.includes(t));
  });
}

/** Página pedida, sempre dentro do que existe (se a lista encolheu, volta para a última). */
export function paginar<T>(lista: T[], pagina: number, porPagina = POR_PAGINA) {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const atual = Math.min(Math.max(1, pagina), paginas);
  const inicio = (atual - 1) * porPagina;
  const itens = lista.slice(inicio, inicio + porPagina);
  return { itens, pagina: atual, paginas, total: lista.length, de: itens.length ? inicio + 1 : 0, ate: inicio + itens.length };
}

export type StatusConta = "ativo" | "pendente" | "inativo";
export const statusConta = (u: { ativo: boolean; cadastro_status?: string }): StatusConta =>
  u.ativo ? "ativo" : u.cadastro_status === "pendente" ? "pendente" : "inativo";
