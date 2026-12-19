import { makeRoutes } from "@/lib/proxy";

const r = makeRoutes("pacientes");
export const GET = r.GET;
export const POST = r.POST;
export const PATCH = r.PATCH;
