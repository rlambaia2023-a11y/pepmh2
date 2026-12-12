import { NextRequest } from "next/server";
import { proxyTo } from "@/lib/proxy";

const ctx = { params: Promise.resolve({ path: [] as string[] }) };
export const GET = (req: NextRequest) => proxyTo("admin", req, "GET", ctx);
export const POST = (req: NextRequest) => proxyTo("admin", req, "POST", ctx);
export const PATCH = (req: NextRequest) => proxyTo("admin", req, "PATCH", ctx);
export const DELETE = (req: NextRequest) => proxyTo("admin", req, "DELETE", ctx);
