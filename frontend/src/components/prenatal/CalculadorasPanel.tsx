"use client";

import { useState } from "react";
import { CampoData } from "@/components/CampoData";
import {
  calcularIGporDUM,
  calcularIGporUSG,
  calcularPesoFetalHadlock,
  calcularBishop,
  formatarIG,
  type ResultadoIG,
  type ResultadoPesoFetal,
  type ResultadoBishop,
  type InputBishop,
} from "@/lib/calculadoras-go";

type Aba = "ig-dum" | "ig-usg" | "peso-fetal" | "bishop";

const NIVEL_COR: Record<string, string> = {
  verde: "bg-green-50 border-green-300 text-green-800",
  amarelo: "bg-yellow-50 border-yellow-300 text-yellow-800",
  laranja: "bg-orange-50 border-orange-300 text-orange-800",
  vermelho: "bg-red-50 border-red-300 text-red-800",
};

// ─── Subcomponente: IG por DUM ────────────────────────────────────────────────

function TabIGDum() {
  const [dum, setDum] = useState("");
  const [resultado, setResultado] = useState<ResultadoIG | null>(null);
  const [erro, setErro] = useState("");

  function calcular() {
    setErro("");
    if (!dum) { setErro("Informe a DUM em dd/mm/aaaa."); return; }
    try { setResultado(calcularIGporDUM(dum)); }
    catch (e) { setResultado(null); setErro(e instanceof Error ? e.message : "Data inválida."); }
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="calc-dum" className="block text-xs font-medium text-slate-600 mb-1">
          Data da Última Menstruação
        </label>
        <CampoData id="calc-dum" value={dum} onChange={(iso) => { setDum(iso); setResultado(null); }}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-pink-300" />
      </div>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <button
        onClick={calcular}
        className="w-full bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
      >
        Calcular IG
      </button>
      {resultado && (
        <div className="bg-pink-50 border border-pink-200 rounded-xl p-4 grid grid-cols-2 gap-3">
          <div className="text-center">
            <div className="text-2xl font-bold text-pink-700">
              {formatarIG(resultado.semanas, resultado.dias)}
            </div>
            <div className="text-xs text-pink-500 mt-1">Idade Gestacional</div>
            <span className="inline-block mt-1 text-xs bg-pink-100 text-pink-700 px-2 py-0.5 rounded-full">
              {resultado.trimestre}
            </span>
          </div>
          <div className="text-center">
            <div className="text-xl font-bold text-purple-700">{resultado.dpp}</div>
            <div className="text-xs text-purple-500 mt-1">DPP</div>
            <div className="text-xs text-slate-400 mt-1">{resultado.totalDias} dias</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente: IG por USG ────────────────────────────────────────────────

function TabIGUsg() {
  const [dataUsg, setDataUsg] = useState("");
  const [semanas, setSemanas] = useState("");
  const [dias, setDias] = useState("");
  const [resultado, setResultado] = useState<ResultadoIG | null>(null);
  const [erro, setErro] = useState("");

  function calcular() {
    setErro("");
    if (!dataUsg || !semanas) { setErro("Data do USG e semanas são obrigatórios."); return; }
    try { setResultado(calcularIGporUSG(dataUsg, parseInt(semanas), parseInt(dias) || 0)); }
    catch (e) { setResultado(null); setErro(e instanceof Error ? e.message : "Dados inválidos."); }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label htmlFor="calc-usg" className="block text-xs font-medium text-slate-600 mb-1">Data do Ultrassom</label>
          <CampoData id="calc-usg" value={dataUsg} onChange={(iso) => { setDataUsg(iso); setResultado(null); }}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-pink-300" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Semanas no laudo</label>
          <input
            type="number" min="0" max="42" placeholder="ex: 12"
            value={semanas}
            onChange={(e) => setSemanas(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-pink-300"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Dias no laudo</label>
          <input
            type="number" min="0" max="6" placeholder="ex: 3"
            value={dias}
            onChange={(e) => setDias(e.target.value)}
            className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-pink-300"
          />
        </div>
      </div>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <button
        onClick={calcular}
        className="w-full bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
      >
        Calcular IG
      </button>
      {resultado && (
        <div className="bg-pink-50 border border-pink-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="text-center">
              <div className="text-2xl font-bold text-pink-700">
                {formatarIG(resultado.semanas, resultado.dias)}
              </div>
              <div className="text-xs text-pink-500 mt-1">IG Atual</div>
              <span className="inline-block mt-1 text-xs bg-pink-100 text-pink-700 px-2 py-0.5 rounded-full">
                {resultado.trimestre}
              </span>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-purple-700">{resultado.dpp}</div>
              <div className="text-xs text-purple-500 mt-1">DPP</div>
            </div>
          </div>
          {resultado.dumCorrigida && (
            <div className="text-center text-xs text-slate-500 bg-white rounded-lg p-2">
              DUM corrigida: <strong>{resultado.dumCorrigida}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente: Peso Fetal (Hadlock) ──────────────────────────────────────

function TabPesoFetal() {
  const [dbp, setDbp] = useState("");
  const [cc, setCc] = useState("");
  const [ca, setCa] = useState("");
  const [fl, setFl] = useState("");
  const [resultado, setResultado] = useState<ResultadoPesoFetal | null>(null);
  const [erro, setErro] = useState("");

  function calcular() {
    setErro("");
    if (!cc || !ca || !fl) { setErro("CC, CA e FL são obrigatórios (medidas em mm)."); return; }
    setResultado(calcularPesoFetalHadlock(parseFloat(cc), parseFloat(ca), parseFloat(fl)));
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">
        Fórmula de Hadlock (1985) — medidas em <strong>mm</strong>. DBP é registrado mas não entra
        nesta variante da fórmula (usa CC, CA e FL).
      </p>
      <div className="grid grid-cols-2 gap-3">
        {[
          { id: "dbp", label: "DBP (mm)", val: dbp, set: setDbp, hint: "ex: 85", required: false },
          { id: "cc",  label: "CC (mm) *",  val: cc,  set: setCc,  hint: "ex: 310", required: true },
          { id: "ca",  label: "CA (mm) *",  val: ca,  set: setCa,  hint: "ex: 280", required: true },
          { id: "fl",  label: "FL (mm) *",  val: fl,  set: setFl,  hint: "ex: 65",  required: true },
        ].map(({ id, label, val, set, hint }) => (
          <div key={id}>
            <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
            <input
              type="number" step="0.1" placeholder={hint}
              value={val}
              onChange={(e) => set(e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm w-full focus:outline-none focus:ring-2 focus:ring-pink-300"
            />
          </div>
        ))}
      </div>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <button
        onClick={calcular}
        className="w-full bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
      >
        Calcular Peso Fetal
      </button>
      {resultado && (
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-4 text-center space-y-1">
          <div className="text-3xl font-bold text-purple-700">{resultado.pesoGramas} g</div>
          <div className="text-sm text-purple-600">
            {(resultado.pesoGramas / 1000).toFixed(2)} kg
          </div>
          <span className="inline-block mt-2 text-xs bg-purple-100 text-purple-700 px-3 py-1 rounded-full font-medium">
            {resultado.classificacao}
          </span>
          <p className="text-xs text-slate-400 mt-2">Margem de erro ±10-15%</p>
        </div>
      )}
    </div>
  );
}

// ─── Subcomponente: Escore de Bishop ─────────────────────────────────────────

type BishopKey = keyof InputBishop;

const BISHOP_CAMPOS: {
  key: BishopKey;
  label: string;
  opcoes: { valor: number; texto: string }[];
}[] = [
  {
    key: "dilatacao",
    label: "1. Dilatação Cervical",
    opcoes: [
      { valor: 0, texto: "Fechado" },
      { valor: 1, texto: "1–2 cm" },
      { valor: 2, texto: "3–4 cm" },
      { valor: 3, texto: "≥5 cm" },
    ],
  },
  {
    key: "esvaecimento",
    label: "2. Esvaecimento/Apagamento",
    opcoes: [
      { valor: 0, texto: "0–30%" },
      { valor: 1, texto: "40–50%" },
      { valor: 2, texto: "60–70%" },
      { valor: 3, texto: "≥80%" },
    ],
  },
  {
    key: "consistencia",
    label: "3. Consistência do Colo",
    opcoes: [
      { valor: 0, texto: "Firme" },
      { valor: 1, texto: "Médio" },
      { valor: 2, texto: "Amolecido" },
    ],
  },
  {
    key: "posicao",
    label: "4. Posição do Colo",
    opcoes: [
      { valor: 0, texto: "Posterior" },
      { valor: 1, texto: "Intermediário" },
      { valor: 2, texto: "Anterior" },
    ],
  },
  {
    key: "altura",
    label: "5. Altura da Apresentação (De Lee)",
    opcoes: [
      { valor: 0, texto: "-3 (alta/móvel)" },
      { valor: 1, texto: "-2" },
      { valor: 2, texto: "-1, 0 (insinuada)" },
      { valor: 3, texto: "+1, +2 (baixa)" },
    ],
  },
];

function TabBishop() {
  const [valores, setValores] = useState<Partial<InputBishop>>({});
  const [resultado, setResultado] = useState<ResultadoBishop | null>(null);
  const [erro, setErro] = useState("");

  function set(key: BishopKey, val: number) {
    setValores((v) => ({ ...v, [key]: val as never }));
  }

  function calcular() {
    setErro("");
    const campos: BishopKey[] = ["dilatacao", "esvaecimento", "consistencia", "posicao", "altura"];
    if (campos.some((k) => valores[k] === undefined)) {
      setErro("Preencha todos os cinco critérios.");
      return;
    }
    setResultado(calcularBishop(valores as InputBishop));
  }

  return (
    <div className="space-y-4">
      {BISHOP_CAMPOS.map(({ key, label, opcoes }) => (
        <div key={key}>
          <p className="text-xs font-medium text-slate-600 mb-2">{label}</p>
          <div className="flex flex-wrap gap-2">
            {opcoes.map(({ valor, texto }) => (
              <button
                key={valor}
                onClick={() => set(key, valor)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  valores[key] === valor
                    ? "bg-pink-600 text-white border-pink-600"
                    : "bg-white text-slate-600 border-slate-200 hover:border-pink-300"
                }`}
              >
                {texto} <span className="opacity-60">({valor}pt)</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      <button
        onClick={calcular}
        className="w-full bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
      >
        Calcular Escore de Bishop
      </button>
      {resultado && (
        <div className={`rounded-xl border-2 p-4 space-y-3 ${NIVEL_COR[resultado.nivel]}`}>
          <div className="text-center">
            <span className="text-5xl font-bold">{resultado.total}</span>
            <span className="text-sm ml-1 opacity-70">/ 13</span>
            <p className="font-semibold mt-1">{resultado.interpretacao}</p>
            <p className="text-xs opacity-80">{resultado.taxaSucesso}</p>
          </div>
          <div className="bg-white/70 rounded-lg p-3 text-sm">
            <strong>Recomendação:</strong> {resultado.recomendacao}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Painel principal ─────────────────────────────────────────────────────────

const ABAS: { id: Aba; label: string; icon: string }[] = [
  { id: "ig-dum",     label: "IG por DUM",    icon: "📅" },
  { id: "ig-usg",     label: "IG por USG",    icon: "🔊" },
  { id: "peso-fetal", label: "Peso Fetal",    icon: "⚖️" },
  { id: "bishop",     label: "Bishop",        icon: "🩺" },
];

export function CalculadorasPanel() {
  const [aba, setAba] = useState<Aba>("ig-dum");

  return (
    <div className="bg-white rounded-2xl border border-pink-100 p-5 shadow-sm">
      <h3 className="font-semibold text-slate-700 mb-4">🧮 Calculadoras Obstétricas</h3>

      {/* Tabs */}
      <div className="flex gap-1 mb-5 bg-slate-50 rounded-xl p-1">
        {ABAS.map(({ id, label, icon }) => (
          <button
            key={id}
            onClick={() => setAba(id)}
            className={`flex-1 text-xs py-1.5 px-2 rounded-lg font-medium transition-colors ${
              aba === id
                ? "bg-white text-pink-700 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <span className="hidden sm:inline">{icon} </span>
            <span className="hidden md:inline">{label}</span>
            <span className="md:hidden">{icon}</span>
          </button>
        ))}
      </div>

      {/* Conteúdo */}
      {aba === "ig-dum"     && <TabIGDum />}
      {aba === "ig-usg"     && <TabIGUsg />}
      {aba === "peso-fetal" && <TabPesoFetal />}
      {aba === "bishop"     && <TabBishop />}

      <p className="text-xs text-slate-400 mt-4 text-center">
        Ferramentas auxiliares — avaliar sempre no contexto clínico completo.
      </p>
    </div>
  );
}
