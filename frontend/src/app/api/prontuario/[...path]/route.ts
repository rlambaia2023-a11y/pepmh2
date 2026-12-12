import { makeRoutes } from "@/lib/proxy";

// Chamadas com IA podem levar até ~1 minuto
export const maxDuration = 120;

const r = makeRoutes("prontuario");
export const GET = r.GET;
export const POST = r.POST;
export const PATCH = r.PATCH;
export const DELETE = r.DELETE;
