export type Paciente = {
  id: string;
  nome: string;
  data_nascimento: string | null;
  idade: number | null;
  cpf: string | null;
  telefone: string | null;
  email: string | null;
  gestacoes: number | null;
  partos: number | null;
  abortos: number | null;
  cesareas: number | null;
  alergias: string | null;
  comorbidades: string | null;
  medicamentos: string | null;
  observacoes: string | null;
  ativo: boolean;
};

/** Paciente escolhida num formulário: com id = ficha cadastrada; sem id = só o nome digitado. */
export type PacienteEscolhida = { id: string | null; nome: string };

/** "AAAA-MM-DD" → "dd/mm/aaaa" sem passar por Date (que voltaria um dia no fuso do Brasil). */
export const dataBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

export const cpfBR = (cpf?: string | null) =>
  cpf ? cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "";
