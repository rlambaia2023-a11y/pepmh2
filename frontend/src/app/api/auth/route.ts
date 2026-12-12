import { NextRequest } from "next/server";
import { proxyTo } from "@/lib/proxy";

const ctx = { params: Promise.resolve({ path: [] as string[] }) };
export const GET = (req: NextRequest) => proxyTo("auth", req, "GET", ctx);
export const POST = (req: NextRequest) => proxyTo("auth", req, "POST", ctx);
