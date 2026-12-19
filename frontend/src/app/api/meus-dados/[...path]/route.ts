import { makeRoutes } from "@/lib/proxy";

const r = makeRoutes("meus-dados");
export const GET = r.GET;
export const POST = r.POST;
export const PATCH = r.PATCH;
export const DELETE = r.DELETE;
