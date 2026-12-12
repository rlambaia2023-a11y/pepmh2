import { NextRequest } from "next/server";
import { proxyPath } from "@/lib/proxy";

export const POST = (req: NextRequest) => proxyPath("/api/auth/webauthn/register-options", req, "POST");
