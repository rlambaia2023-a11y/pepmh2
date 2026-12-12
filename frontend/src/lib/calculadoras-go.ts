/**
 * Calculadoras obstétricas GO — funções puras portadas do gineco-ai.
 * Sem dependências externas; testáveis isoladamente.
 *
 * Correção de fuso: "AAAA-MM-DD" → parseDateLocal() interpreta no fuso
 * local, evitando a armadilha do new Date("AAAA-MM-DD") que usa UTC
 * e faz a DPP sair 1 dia antes no Brasil (GMT-3).
 */

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface ResultadoIG {
  semanas: number;
  dias: number;
  dpp: string;          // "DD/MM/AAAA"
  dppDate: Date;
  trimestre: "1º Trimestre" | "2º Trimestre" | "3º Trimestre";
  totalDias: number;
  dumCorrigida?: string; // somente no cálculo por USG
}

export interface ResultadoPesoFetal {
  pesoGramas: number;
  classificacao: string;   // faixa de peso ao nascer — adequação à IG exige curva de percentis
}

export type NivelBishop = "verde" | "amarelo" | "laranja" | "vermelho";

export interface ResultadoBishop {
  total: number;
  interpretacao: string;
  recomendacao: string;
  taxaSucesso: string;
  nivel: NivelBishop;
}

export interface InputBishop {
  dilatacao: 0 | 1 | 2 | 3;
  esvaecimento: 0 | 1 | 2 | 3;
  consistencia: 0 | 1 | 2;
  posicao: 0 | 1 | 2;
  altura: 0 | 1 | 2 | 3;
}

// ─── Helpers internos ─────────────────────────────────────────────────────────

function parseDateLocal(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function todayMidnight(): Date {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}

// 1º trimestre até 13s6d · 2º de 14s0d a 27s6d · 3º a partir de 28s0d
function trimestre(semanas: number): ResultadoIG["trimestre"] {
  if (semanas < 14) return "1º Trimestre";
  if (semanas < 28) return "2º Trimestre";
  return "3º Trimestre";
}

// ─── IG por DUM ───────────────────────────────────────────────────────────────

/**
 * Calcula a IG a partir da Data da Última Menstruação.
 * @param dum string "AAAA-MM-DD"
 */
export function calcularIGporDUM(dum: string): ResultadoIG {
  const dumDate = parseDateLocal(dum);
  const today = todayMidnight();
  const diff = Math.round((today.getTime() - dumDate.getTime()) / 86_400_000);
  if (Number.isNaN(diff)) throw new Error("Data inválida.");
  if (diff < 0) throw new Error("A DUM não pode ser uma data futura.");
  if (diff > 45 * 7) throw new Error("A DUM informada dá mais de 45 semanas. Confira a data.");
  const totalDias = diff;
  const semanas = Math.floor(totalDias / 7);
  const dias = totalDias % 7;

  const dppDate = new Date(dumDate);
  dppDate.setDate(dppDate.getDate() + 280);

  return {
    semanas,
    dias,
    dpp: dppDate.toLocaleDateString("pt-BR"),
    dppDate,
    trimestre: trimestre(semanas),
    totalDias,
  };
}

// ─── IG por USG ───────────────────────────────────────────────────────────────

/**
 * Calcula a IG a partir de ultrassonografia anterior.
 * @param dataUSG  string "AAAA-MM-DD" — data em que o USG foi realizado
 * @param semanasUSG semanas informadas no laudo
 * @param diasUSG   dias informados no laudo (padrão 0)
 */
export function calcularIGporUSG(
  dataUSG: string,
  semanasUSG: number,
  diasUSG = 0,
): ResultadoIG {
  const usgDate = parseDateLocal(dataUSG);
  const today = todayMidnight();
  const diasDesdeUSG = Math.round((today.getTime() - usgDate.getTime()) / 86_400_000);
  if (Number.isNaN(diasDesdeUSG)) throw new Error("Data inválida.");
  if (diasDesdeUSG < 0) throw new Error("A data do USG não pode ser futura.");
  if (semanasUSG < 4 || semanasUSG > 42 || diasUSG < 0 || diasUSG > 6) {
    throw new Error("IG do USG fora do intervalo (semanas de 4 a 42, dias de 0 a 6).");
  }

  const usgTotalDias = semanasUSG * 7 + diasUSG;
  const totalDias = usgTotalDias + diasDesdeUSG;
  const semanas = Math.floor(totalDias / 7);
  const dias = totalDias % 7;

  const dumCorrigidaDate = new Date(usgDate);
  dumCorrigidaDate.setDate(dumCorrigidaDate.getDate() - usgTotalDias);

  const dppDate = new Date(dumCorrigidaDate);
  dppDate.setDate(dppDate.getDate() + 280);

  return {
    semanas,
    dias,
    dpp: dppDate.toLocaleDateString("pt-BR"),
    dppDate,
    trimestre: trimestre(semanas),
    totalDias,
    dumCorrigida: dumCorrigidaDate.toLocaleDateString("pt-BR"),
  };
}

// ─── Peso fetal — Hadlock 1985 ────────────────────────────────────────────────

/**
 * Estima o peso fetal pela fórmula de Hadlock (1985).
 * Recebe medidas em milímetros (como informadas no USG), converte para cm
 * internamente. O DBP é registrado mas não entra na fórmula desta variante.
 *
 * log10(peso) = 1.326 - 0.00326·CA·FL + 0.0107·CC + 0.0438·CA + 0.158·FL
 *
 * @param ccMm  Circunferência cefálica em mm
 * @param caMm  Circunferência abdominal em mm
 * @param flMm  Comprimento do fêmur em mm
 */
export function calcularPesoFetalHadlock(
  ccMm: number,
  caMm: number,
  flMm: number,
): ResultadoPesoFetal {
  const cc = ccMm / 10;
  const ca = caMm / 10;
  const fl = flMm / 10;

  const logPeso = 1.326 - 0.00326 * ca * fl + 0.0107 * cc + 0.0438 * ca + 0.158 * fl;
  const pesoGramas = Math.round(Math.pow(10, logPeso));

  // Sem a IG não dá para dizer se o peso é adequado: a faixa abaixo é a de peso ao nascer.
  // Para adequação (PIG/AIG/GIG), compare com a curva de percentis da IG.
  let classificacao: string;
  if (pesoGramas < 2500) classificacao = "Menos de 2.500 g — compare com o percentil da IG";
  else if (pesoGramas < 4000) classificacao = "Entre 2.500 e 3.999 g — compare com o percentil da IG";
  else classificacao = "4.000 g ou mais — macrossomia se a termo";

  return { pesoGramas, classificacao };
}

// ─── Escore de Bishop ─────────────────────────────────────────────────────────

/**
 * Calcula o Escore de Bishop para predição do sucesso da indução do parto.
 * Pontuação máxima: 13.
 */
export function calcularBishop(input: InputBishop): ResultadoBishop {
  const total =
    input.dilatacao + input.esvaecimento + input.consistencia + input.posicao + input.altura;

  // Leitura clássica do escore (Bishop 1964): ≥8 favorável; ≤6 desfavorável.
  // Sem percentuais de sucesso: variam muito entre populações e protocolos.
  let interpretacao: string;
  let recomendacao: string;
  let taxaSucesso: string;
  let nivel: NivelBishop;

  if (total >= 8) {
    interpretacao = "Colo favorável";
    recomendacao = "A indução pode começar direto com ocitocina/amniotomia, conforme protocolo do serviço.";
    taxaSucesso = "Probabilidade de parto vaginal semelhante à do trabalho de parto espontâneo.";
    nivel = "verde";
  } else if (total >= 7) {
    interpretacao = "Colo intermediário";
    recomendacao = "Avaliar preparo cervical antes da ocitocina, conforme o caso.";
    taxaSucesso = "Probabilidade intermediária de sucesso da indução.";
    nivel = "amarelo";
  } else if (total >= 4) {
    interpretacao = "Colo desfavorável";
    recomendacao = "Preparo cervical indicado antes da ocitocina (misoprostol ou método mecânico).";
    taxaSucesso = "Menor probabilidade de parto vaginal sem preparo cervical.";
    nivel = "laranja";
  } else {
    interpretacao = "Colo muito desfavorável";
    recomendacao = "Preparo cervical indicado; reavaliar a indicação e o momento da indução.";
    taxaSucesso = "Baixa probabilidade de parto vaginal sem preparo cervical.";
    nivel = "vermelho";
  }

  return { total, interpretacao, recomendacao, taxaSucesso, nivel };
}

// ─── Utilitário: formatar IG para display ─────────────────────────────────────

export function formatarIG(semanas: number, dias: number): string {
  if (dias === 0) return `${semanas}s`;
  return `${semanas}s ${dias}d`;
}
