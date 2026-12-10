import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-white flex items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-6">
        <div>
          <h1 className="text-4xl font-bold text-indigo-700">PEPMH2</h1>
          <p className="text-slate-500 mt-2">
            Prontuário Inteligente<br />
            <span className="font-medium text-slate-700">Ginecologia e Obstetrícia</span>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <Link
            href="/prontuario"
            className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-6 py-4 font-medium transition-colors"
          >
            📋 Prontuário + IA
          </Link>
          <Link
            href="/pre-natal"
            className="bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200 rounded-xl px-6 py-4 font-medium transition-colors"
          >
            🤰 Pré-natal
          </Link>
          <Link
            href="/tego"
            className="bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl px-6 py-4 font-medium transition-colors"
          >
            🎓 Preparação TEGO
          </Link>
          <Link
            href="/agenda"
            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl px-6 py-4 font-medium transition-colors"
          >
            📅 Agenda GO
          </Link>
          <Link
            href="/teleconsulta"
            className="bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-xl px-6 py-4 font-medium transition-colors"
          >
            📹 Teleconsulta
          </Link>
        </div>

        <p className="text-xs text-slate-400">
          MHCuidar · HarrisonCosta@2026
        </p>
      </div>
    </div>
  );
}
