// Busca, filtro e paginação das listas de pessoas (Admin e Alunos). Roda junto em: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { buscarPessoas, paginar, statusConta } from "../src/lib/listas.ts";

const gente = [
  { nome: "Ângela Conceição TESTE", email: "angela@teste.com" },
  { nome: "Bruno Lima TESTE", email: "bl@hospital.com" },
  { nome: "Carla Lima TESTE", email: "carla@teste.com" },
];
const nomes = (q: string) => buscarPessoas(gente, q).map((p) => p.nome.split(" ")[0]);

test("busca por nome ou e-mail, sem ligar para acento, maiúscula ou espaço sobrando", () => {
  assert.deepEqual(nomes("angela conceicao"), ["Ângela"]);
  assert.deepEqual(nomes("  LIMA "), ["Bruno", "Carla"]);
  assert.deepEqual(nomes("lima carla"), ["Carla"]);
  assert.deepEqual(nomes("@hospital"), ["Bruno"]);
  assert.equal(nomes("").length, 3);
  assert.deepEqual(nomes("zzz"), []);
});

test("paginação mostra todos, uma vez cada, e não sai do limite", () => {
  const lista = Array.from({ length: 23 }, (_, i) => i);
  const p = [1, 2, 3].map((n) => paginar(lista, n, 10));
  assert.deepEqual(p.flatMap((x) => x.itens), lista);
  assert.deepEqual([p[2].de, p[2].ate, p[2].total, p[2].paginas], [21, 23, 23, 3]);
  assert.equal(paginar(lista, 99, 10).pagina, 3);
  assert.equal(paginar(lista, 0, 10).pagina, 1);
  assert.equal(paginar(lista.slice(0, 10), 2, 10).pagina, 1);
  assert.deepEqual([paginar([], 1).de, paginar([], 1).ate, paginar([], 1).paginas], [0, 0, 1]);
});

test("status da conta", () => {
  assert.equal(statusConta({ ativo: true, cadastro_status: "aprovado" }), "ativo");
  assert.equal(statusConta({ ativo: false, cadastro_status: "pendente" }), "pendente");
  assert.equal(statusConta({ ativo: false, cadastro_status: "rejeitado" }), "inativo");
  assert.equal(statusConta({ ativo: false, cadastro_status: "aprovado" }), "inativo");
});
