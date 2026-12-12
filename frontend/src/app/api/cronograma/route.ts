import { NextRequest } from "next/server";
import { proxyTo } from "@/lib/proxy";

const ctx = { params: Promise.resolve({ path: [""] }) };
export const GET = (req: NextRequest) => proxyTo("cronograma", req, "GET", ctx);
export const POST = (req: NextRequest) => proxyTo("cronograma", req, "POST", ctx);
