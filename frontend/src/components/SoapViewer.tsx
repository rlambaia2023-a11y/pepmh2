"use client";

interface Props {
  soap: string | null;
  loading: boolean;
}

export function SoapViewer({ soap, loading }: Props) {
  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex items-center justify-center min-h-[400px]">
        <div className="text-center space-y-3">
          <div className="animate-spin text-4xl">⚕️</div>
          <p className="text-slate-500 text-sm">Gemini 2.0 Flash analisando o caso clínico...</p>
        </div>
      </div>
    );
  }

  if (!soap) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-dashed border-slate-200 p-6 flex items-center justify-center min-h-[400px]">
        <div className="text-center text-slate-400">
          <div className="text-5xl mb-3">📄</div>
          <p className="text-sm">O prontuário estruturado aparecerá aqui</p>
        </div>
      </div>
    );
  }

  // Renderiza seções SOAP com destaque visual
  const sections = soap.split(/\*\*([^*]+)\*\*/g);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-700 text-lg">📝 Prontuário Gerado</h2>
        <button
          onClick={() => navigator.clipboard.writeText(soap)}
          className="text-xs text-slate-400 hover:text-slate-600 border border-slate-200 px-2 py-1 rounded-md"
        >
          Copiar
        </button>
      </div>

      <div className="prose prose-sm max-w-none">
        {soap.split("\n").map((linha, i) => {
          // Seções SOAP
          if (/^\*\*(SUBJETIVO|OBJETIVO|AVALIAÇÃO|PLANO|CID-10|Observações)/.test(linha)) {
            const titulo = linha.replace(/\*\*/g, "").replace(":", "");
            const cores: Record<string, string> = {
              SUBJETIVO: "bg-blue-50 text-blue-800 border-blue-200",
              OBJETIVO: "bg-green-50 text-green-800 border-green-200",
              AVALIAÇÃO: "bg-orange-50 text-orange-800 border-orange-200",
              PLANO: "bg-purple-50 text-purple-800 border-purple-200",
              "CID-10 sugerido": "bg-slate-50 text-slate-700 border-slate-200",
              "Observações clínicas": "bg-yellow-50 text-yellow-800 border-yellow-200",
            };
            const cor = Object.entries(cores).find(([k]) => titulo.includes(k))?.[1]
              ?? "bg-slate-50 text-slate-700 border-slate-200";
            return (
              <div key={i} className={`font-semibold text-sm px-3 py-1.5 rounded-md border mt-4 mb-1 ${cor}`}>
                {titulo}
              </div>
            );
          }

          // Alertas de risco
          if (linha.includes("⚠️")) {
            return (
              <p key={i} className="text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1 text-sm font-medium">
                {linha}
              </p>
            );
          }

          // Linha vazia
          if (!linha.trim()) return <div key={i} className="h-1" />;

          return (
            <p key={i} className="text-slate-700 text-sm leading-relaxed">
              {linha}
            </p>
          );
        })}
      </div>
    </div>
  );
}
