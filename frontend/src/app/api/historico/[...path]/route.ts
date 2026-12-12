import { makeRoutes } from "@/lib/proxy";

const r = makeRoutes("historico");
export const GET = r.GET;
export const POST = r.POST;
export const PATCH = r.PATCH;
export const DELETE = r.DELETE;
