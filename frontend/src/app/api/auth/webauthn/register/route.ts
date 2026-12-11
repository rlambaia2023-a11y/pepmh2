import { NextRequest, NextResponse } from 'next/server';

const BACKEND = process.env.BACKEND_URL || 'https://pepmh2-production.up.railway.app';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const body = await req.json();
  const res = await fetch(`${BACKEND}/api/auth/webauthn/register`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
