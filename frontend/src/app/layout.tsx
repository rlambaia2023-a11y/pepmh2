import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PEPMH2 — Ginecologia & Obstetrícia",
  description: "Sistema clínico GO com MedGemma 2 offline",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-gradient-to-br from-pink-50 via-white to-purple-50">
        <nav className="bg-white border-b border-pink-100 px-6 py-3 flex items-center gap-6 shadow-sm">
          <a href="/" className="font-bold text-pink-700 text-lg">PEPMH2</a>
          <div className="flex gap-4 text-sm">
            <a href="/prontuario"  className="text-slate-600 hover:text-pink-700 transition-colors">📋 Prontuário</a>
            <a href="/pre-natal"   className="text-slate-600 hover:text-pink-700 transition-colors">🤱 Pré-natal</a>
            <a href="/tego"        className="text-slate-600 hover:text-pink-700 transition-colors">🎓 TEGO</a>
            <a href="/agenda"      className="text-slate-600 hover:text-pink-700 transition-colors">📅 Agenda</a>
            <a href="/teleconsulta" className="text-slate-600 hover:text-pink-700 transition-colors">📹 Teleconsulta</a>
          </div>
        </nav>
        <main className="px-4 py-6 max-w-7xl mx-auto">
          {children}
        </main>
      </body>
    </html>
  );
}
