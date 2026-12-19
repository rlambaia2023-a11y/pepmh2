/**
 * Datas do sistema: na tela, sempre dd/mm/aaaa, 24h e horário de Brasília; na API e no banco, sempre ISO.
 * Nenhuma tela formata data por conta própria (tests/datas.test.mts confere).
 *
 * "dia" = texto "AAAA-MM-DD", sem hora nem fuso. Nunca passe um dia por new Date(): viraria 21h do dia anterior.
 */
export const FUSO = "America/Sao_Paulo";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const partes = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

/** Instante → dia e hora em Brasília, qualquer que seja o fuso do aparelho. */
export function emBrasilia(quando: string | Date): { dia: string; hora: string } {
  const p = Object.fromEntries(partes.formatToParts(new Date(quando)).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** Dia ou instante → "dd/mm/aaaa". */
export function dataBR(valor?: string | Date | null): string {
  if (!valor) return "";
  const dia = typeof valor === "string" && DIA.test(valor) ? valor : emBrasilia(valor).dia;
  return dia.split("-").reverse().join("/");
}

export const horaBR = (quando: string | Date) => emBrasilia(quando).hora;
export const dataHoraBR = (quando?: string | Date | null) => (quando ? `${dataBR(quando)} ${horaBR(quando)}` : "");

/** "dd/mm/aaaa" → dia; null se a data não existir (31/02, por exemplo). */
export function paraISO(br: string): string | null {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export const horaValida = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** Dia e hora de Brasília → instante ISO para a API. O Brasil não tem horário de verão desde 2019. */
export const paraInstante = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`).toISOString();

export const hojeISO = (agora = new Date()) => emBrasilia(agora).dia;

const utc = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
export const somaDias = (dia: string, n: number) => new Date(utc(dia) + n * 86_400_000).toISOString().slice(0, 10);
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate) - utc(de)) / 86_400_000);

/** Segunda-feira da semana do dia. */
export const segundaDaSemana = (dia: string) => somaDias(dia, -((new Date(utc(dia)).getUTCDay() + 6) % 7));

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export const diaSemana = (dia: string) => SEMANA[new Date(utc(dia)).getUTCDay()];

/** Próxima hora cheia em Brasília: 14:05 → 15:00; 23:10 → 00:00 do dia seguinte. */
export function proximaHoraCheia(agora = new Date()): { dia: string; hora: string } {
  return emBrasilia(new Date((Math.floor(agora.getTime() / 3_600_000) + 1) * 3_600_000));
}
