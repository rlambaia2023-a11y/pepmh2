import { makeRoutes } from "@/lib/proxy";

// Geração de questões/casos e o preparo do simulado pela IA podem levar até ~1-2 min
export const maxDuration = 120;

const r = makeRoutes("tego");
export const GET = r.GET;
export const POST = r.POST;
