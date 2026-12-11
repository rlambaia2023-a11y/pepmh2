import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PEPMH2 — Ginecologia & Obstetrícia",
    short_name: "PEPMH2",
    description: "Sistema clínico GO com IA clínica (Gemini 2.0 Flash · Claude)",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f6f9",
    theme_color: "#c73b82",
    orientation: "portrait-primary",
    scope: "/",
    categories: ["medical", "health"],
    icons: [
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "Agenda",
        url: "/agenda",
        description: "Abrir agenda GO",
      },
      {
        name: "Prontuário + IA",
        url: "/prontuario",
        description: "Abrir prontuário com IA",
      },
      {
        name: "Pré-natal",
        url: "/pre-natal",
        description: "Módulo pré-natal",
      },
    ],
  };
}
