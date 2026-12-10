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
  classificacao: "Abaixo do esperado" | "Adequado para idade gestacional" | "Acima do esperado";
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

function trimestre(semanas: number): ResultadoIG["trimestre"] {
  if (semanas < 13) return "1º Trimestre";
  if (semanas < 27) return "2º Trimestre";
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
  const totalDias = Math.round(Math.abs(today.getTime() - dumDate.getTime()) / 86_400_000);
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
  const diasDesdeUSG = Math.round(Math.abs(today.getTime() - usgDate.getTime()) / 86_400_000);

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

  let classificacao: ResultadoPesoFetal["classificacao"];
  if (pesoGramas < 2500) classificacao = "Abaixo do esperado";
  else if (pesoGramas <= 3500) classificacao = "Adequado para idade gestacional";
  else classificacao = "Acima do esperado";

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

  let interpretacao: string;
  let recomendacao: string;
  let taxaSucesso: string;
  let nivel: NivelBishop;

  if (total >= 9) {
    interpretacao = "Condições Extremamente Favoráveis";
    recomendacao = "Alto índice de sucesso na indução do parto. Condições ideais para iniciar indução.";
    taxaSucesso = "Taxa de sucesso >90%";
    nivel = "verde";
  } else if (total >= 8) {
    interpretacao = "Condições Muito Favoráveis";
    recomendacao = "Boas condições cervicais. Indução tem alta probabilidade de sucesso.";
    taxaSucesso = "Taxa de sucesso 85-90%";
    nivel = "verde";
  } else if (total >= 6) {
    interpretacao = "Condições Moderadamente Favoráveis";
    recomendacao =
      "Condições cervicais intermediárias. Indução pode ser tentada, mas considerar amadurecimento cervical.";
    taxaSucesso = "Taxa de sucesso 60-75%";
    nivel = "amarelo";
  } else if (total >= 4) {
    interpretacao = "Condições Desfavoráveis";
    recomendacao =
      "Amadurecimento cervical recomendado antes da indução (misoprostol, dinoprostone ou balão).";
    taxaSucesso = "Taxa de sucesso 40-50%";
    nivel = "laranja";
  } else {
    interpretacao = "Condições Muito Desfavoráveis";
    recomendacao =
      "Amadurecimento cervical OBRIGATÓRIO antes da indução. Considerar cesárea se indicação urgente.";
    taxaSucesso = "Taxa de sucesso <30%";
    nivel = "vermelho";
  }

  return { total, interpretacao, recomendacao, taxaSucesso, nivel };
}

// ─── Utilitário: formatar IG para display ─────────────────────────────────────

export function formatarIG(semanas: number, dias: number): string {
  if (dias === 0) return `${semanas}s`;
  return `${semanas}s ${dias}d`;
}
