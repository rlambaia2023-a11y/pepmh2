import { makeRoutes } from "@/lib/proxy";

// A IA pesquisa e cruza fontes antes de responder: pode levar até ~1 minuto
export const maxDuration = 120;

const r = makeRoutes("pergunte-ia");
export const GET = r.GET;
export const POST = r.POST;
export const DELETE = r.DELETE;
