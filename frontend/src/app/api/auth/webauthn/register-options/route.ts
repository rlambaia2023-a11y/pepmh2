import { NextRequest, NextResponse } from 'next/server';

const BACKEND = process.env.BACKEND_URL || 'https://pepmh2-production.up.railway.app';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const res = await fetch(`${BACKEND}/api/auth/webauthn/register-options`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
  });
  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
