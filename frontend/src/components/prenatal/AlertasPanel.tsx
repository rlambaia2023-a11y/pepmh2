"use client";

interface Alerta {
  nivel: "URGENTE" | "ATENCAO" | "INFO";
  mensagem: string;
  conduta: string;
}

const cores: Record<string, string> = {
  URGENTE:  "bg-red-50 border-red-300 text-red-800",
  ATENCAO:  "bg-orange-50 border-orange-300 text-orange-800",
  INFO:     "bg-blue-50 border-blue-200 text-blue-800",
};

const badges: Record<string, string> = {
  URGENTE: "bg-red-500 text-white",
  ATENCAO: "bg-orange-400 text-white",
  INFO:    "bg-blue-400 text-white",
};

export function AlertasPanel({ alertas }: { alertas: Alerta[] }) {
  const urgentes = alertas.filter((a) => a.nivel === "URGENTE");
  const atencao  = alertas.filter((a) => a.nivel === "ATENCAO");
  const info     = alertas.filter((a) => a.nivel === "INFO");
  const ordenados = [...urgentes, ...atencao, ...info];

  return (
    <div className="bg-white rounded-2xl border border-orange-100 p-4 space-y-3">
      <h3 className="font-semibold text-slate-700 flex items-center gap-2">
        🚨 Alertas Clínicos
        {urgentes.length > 0 && (
          <span className="bg-red-500 text-white text-xs px-2 py-0.5 rounded-full animate-pulse">
            {urgentes.length} urgente{urgentes.length > 1 ? "s" : ""}
          </span>
        )}
      </h3>

      {ordenados.map((alerta, i) => (
        <div
          key={i}
          className={`border rounded-xl p-3 space-y-1 ${cores[alerta.nivel]}`}
        >
          <div className="flex items-start gap-2">
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${badges[alerta.nivel]}`}>
              {alerta.nivel}
            </span>
            <p className="text-sm font-medium leading-tight">{alerta.mensagem}</p>
          </div>
          <p className="text-xs opacity-80 ml-14 leading-relaxed">{alerta.conduta}</p>
        </div>
      ))}
    </div>
  );
}
