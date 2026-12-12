export type GrandeArea = { total: number; acertos: number; taxa: number | null; meta: number; atingiu_meta: boolean };

export type Historico = {
  usuario: { id: string; nome: string; role: string; email?: string; desde?: string };
  kpis: {
    questoes: number; acertos: number; taxa: number | null; tempo_medio_segundos: number | null;
    dias_ativos_30d: number; sequencia_dias: number; ultima_atividade: string | null;
    casos_clinicos: number; resumos: number; aulas_assistidas: number;
  };
  por_area: { area_id: number; nome: string; total: number; acertos: number; taxa: number | null; grande_area: string }[];
  grandes_areas: { ginecologia: GrandeArea; obstetricia: GrandeArea };
  evolucao_semanal: { semana: string; total: number; acertos: number; taxa: number | null }[];
  comparacao_turma: { alunos_na_comparacao: number; media_turma: number | null; percentil: number | null };
  flashcards: { total: number; pendentes_hoje: number; dominados: number; revisoes: number };
  aulas: { id: string; titulo: string; data_aula: string; status: string; professor_nome: string | null }[];
  simulados: { id: string; modo: string; total_questoes: number; total_respondidas: number; total_acertos: number;
    nota_percentual: number | null; aprovado: boolean | null; nota_ginecologia: number | null;
    nota_obstetricia: number | null; created_at: string }[];
  cronograma_semana?: { semana_inicio: string; tarefas: number; concluidas: number } | null;
  timeline: { tipo: string; data: string; area: string | null; topico: string | null; titulo: string; detalhe: Record<string, unknown> }[];
  preferencias: { data_prova: string | null; dias_ate_prova: number | null };
  docencia?: {
    salas_criadas: number; presencas_recebidas: number; alunos_atendidos: number; anotacoes_feitas: number;
    salas: { id: string; nome: string; created_at: string; presencas: number; participantes: number }[];
  };
  anotacoes?: { id: string; texto: string; created_at: string; autor_nome: string | null; autor_role: string | null }[];
};

export type AlunoResumo = {
  id: string; nome: string; email: string; questoes: number; acertos: number; taxa: number | null;
  aulas: number; flashcards_pendentes: number; ultima_atividade: string | null;
  dias_sem_estudar: number | null; alertas: string[]; turmas?: string[];
};

export const ROLE_LABEL: Record<string, string> = {
  admin: "Administrador", professor: "Professor", mentor: "Mentor", aluno: "Aluno",
};

export function fmtData(iso: string | null | undefined, comHora = true) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "2-digit",
    ...(comHora ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "America/Sao_Paulo",
  });
}

export function fmtTempo(seg: number | null | undefined) {
  if (!seg) return "—";
  const m = Math.floor(seg / 60), s = seg % 60;
  return m ? `${m}min ${s.toString().padStart(2, "0")}s` : `${s}s`;
}
