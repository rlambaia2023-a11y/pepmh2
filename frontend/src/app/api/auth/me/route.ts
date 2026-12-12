import { NextRequest } from "next/server";
import { proxyPath } from "@/lib/proxy";

export const GET = (req: NextRequest) => proxyPath("/api/auth/me", req, "GET");
