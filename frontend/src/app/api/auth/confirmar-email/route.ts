import { NextRequest } from "next/server";
import { proxyTo } from "@/lib/proxy";

const ctx = { params: Promise.resolve({ path: ["confirmar-email"] }) };
export const POST = (req: NextRequest) => proxyTo("auth", req, "POST", ctx);
