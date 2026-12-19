import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TEGO AprovaIA — Use seu tempo a seu favor",
    short_name: "TEGO AprovaIA",
    description: "Use seu tempo a seu favor. Preparação para o TEGO em Ginecologia e Obstetrícia",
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
