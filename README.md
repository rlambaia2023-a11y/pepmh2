# PEPMH2 — Prontuário Inteligente GO

Sistema especializado em Ginecologia e Obstetrícia com IA clínica (MedGemma 2).

## Stack
- **Frontend**: Next.js 15 + TypeScript + Tailwind CSS + shadcn/ui
- **Backend**: FastAPI (Python 3.11+)
- **IA local**: MedGemma 2 via Ollama
- **IA cloud**: Google Vertex AI (fallback)
- **Banco**: PostgreSQL + Prisma ORM
- **Auth**: Supabase Auth
- **Deploy**: Vercel (frontend) + Railway (backend)

## Módulos MVP
1. Prontuário GO-específico (pré-natal, ginecológico, obstétrico)
2. SOAP estruturado por IA
3. Cálculo automático de IG/DPP
4. Sugestão de CID-10

## Quickstart

### Backend (IA)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### MedGemma 2 local
```bash
ollama pull medgemma2
ollama serve
```
