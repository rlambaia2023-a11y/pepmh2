// Rodar em frontend/: npm test  (repete em três fusos de aparelho)
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { calcularBishop, calcularIGporDUM, calcularIGporUSG, calcularPesoFetalHadlock } from "../src/lib/calculadoras-go.ts";
import { dataBR, dataHoraBR, diaSemana, diasEntre, hojeISO, horaValida, paraInstante, paraISO, proximaHoraCheia, segundaDaSemana, somaDias } from "../src/lib/datas.ts";

test("05/12/2026 é 5 de dezembro, digitada e exibida", () => {
  assert.equal(paraISO("05/12/2026"), "2026-12-05");
  assert.equal(dataBR("2026-12-05"), "05/12/2026");
  assert.equal(diaSemana("2026-12-05"), "sábado");
  assert.equal(dataHoraBR(paraInstante("2026-12-05", "14:30")), "05/12/2026 14:30");
  assert.equal(dataBR(null), "");
});

test("data que não existe é recusada", () => {
  for (const x of ["31/02/2026", "12/31/2026", "29/02/2027", "00/12/2026", "5/12/2026", "2026-12-05"]) assert.equal(paraISO(x), null, x);
  assert.equal(paraISO("29/02/2028"), "2028-02-29");
});

test("dia de Brasília perto da meia-noite, na virada de mês e de ano", () => {
  assert.equal(hojeISO(new Date("2026-12-06T02:59:00Z")), "2026-12-05");
  assert.equal(hojeISO(new Date("2026-12-06T03:00:00Z")), "2026-12-06");
  assert.equal(dataHoraBR("2027-01-01T02:30:00Z"), "31/12/2026 23:30");
  assert.equal(dataHoraBR("2027-01-01T03:00:00Z"), "01/01/2027 00:00");
  assert.equal(somaDias("2026-12-31", 1), "2027-01-01");
  assert.equal(somaDias("2026-12-01", -1), "2026-11-30");
  assert.equal(diasEntre("2026-12-05", "2027-01-05"), 31);
});

test("próxima hora cheia, inclusive na virada do ano", () => {
  assert.deepEqual(proximaHoraCheia(new Date("2026-12-05T17:05:00Z")), { dia: "2026-12-05", hora: "15:00" });
  assert.deepEqual(proximaHoraCheia(new Date("2026-12-05T17:00:00Z")), { dia: "2026-12-05", hora: "15:00" });
  assert.deepEqual(proximaHoraCheia(new Date("2027-01-01T02:10:00Z")), { dia: "2027-01-01", hora: "00:00" });
});

test("hora em 24h", () => {
  for (const h of ["00:00", "23:59"]) assert.ok(horaValida(h));
  for (const h of ["24:00", "12:60", "9:00", ""]) assert.ok(!horaValida(h));
});

test("semana começa na segunda, atravessando o ano", () => {
  assert.equal(segundaDaSemana("2027-01-03"), "2026-12-28");
  assert.equal(segundaDaSemana("2026-12-28"), "2026-12-28");
});

test("IG por DUM digitada em dd/mm/aaaa", () => {
  const r = calcularIGporDUM(paraISO("05/12/2026")!, "2026-12-19");
  assert.deepEqual([r.semanas, r.dias, r.dpp], [2, 0, "11/09/2027"]);
  const v = calcularIGporDUM(paraISO("05/12/2026")!, "2027-01-05");
  assert.deepEqual([v.semanas, v.dias], [4, 3]);
  const m = calcularIGporDUM(paraISO("28/11/2026")!, "2026-12-05");
  assert.deepEqual([m.semanas, m.dias], [1, 0]);
  assert.throws(() => calcularIGporDUM("2026-12-20", "2026-12-19"), /futura/);
});

test("IG por USG, peso fetal e Bishop seguem iguais", () => {
  const r = calcularIGporUSG("2026-12-05", 12, 0, "2027-01-02");
  assert.deepEqual([r.semanas, r.dias, r.dpp, r.dumCorrigida], [16, 0, "19/06/2027", "12/09/2026"]);
  const esperado = Math.round(10 ** (1.326 - 0.00326 * 28 * 6.5 + 0.0107 * 31 + 0.0438 * 28 + 0.158 * 6.5));
  assert.equal(calcularPesoFetalHadlock(310, 280, 65).pesoGramas, esperado);
  assert.equal(calcularBishop({ dilatacao: 2, esvaecimento: 2, consistencia: 2, posicao: 1, altura: 1 }).total, 8);
});

test("nenhuma tela usa campo de data do navegador nem formata data por conta própria", () => {
  const ruins: string[] = [];
  for (const f of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(f) || /lib[\\/]datas\.ts$/.test(f)) continue;
    const s = readFileSync(`src/${f}`, "utf8");
    if (/type="(date|datetime-local|time|month|week)"|toLocale(Date|Time)String|\)\.toLocaleString|DateTimeFormat/.test(s)) ruins.push(f);
  }
  assert.deepEqual(ruins, []);
});
