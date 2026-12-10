# PEPMH2 — Como rodar

## Pré-requisitos
- Docker + Docker Compose v2
- 8 GB RAM (16 GB recomendado com MedGemma 2)

---

## 1. Configurar variáveis de ambiente

```bash
cp .env.example .env
# Edite .env e defina:
#   POSTGRES_PASSWORD=...
#   NEXTAUTH_SECRET=...  (openssl rand -base64 32)
#   JITSI_JWT_SECRET=... (openssl rand -hex 32)
```

## 2. Subir os serviços

```bash
# Stack completa (sem Jitsi self-hosted)
docker compose up -d

# Com Jitsi self-hosted para teleconsulta
docker compose --profile jitsi up -d
```

## 3. Baixar o MedGemma 2 (uma vez)

```bash
docker compose exec ollama ollama pull medgemma2
```

> Tamanho: ~5 GB. Enquanto baixa, o backend usa o fallback Vertex AI se configurado.

## 4. Acessar

| Serviço     | URL                       |
|-------------|---------------------------|
| Frontend    | http://localhost:3000     |
| Backend API | http://localhost:8000     |
| API Docs    | http://localhost:8000/docs |
| Ollama      | http://localhost:11434    |
| Jitsi*      | http://localhost:8443     |

*apenas com `--profile jitsi`

---

## Desenvolvimento local (sem Docker)

### Backend
```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env   # ajuste DATABASE_URL para localhost
uvicorn app.main:app --reload
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env.local   # ajuste BACKEND_URL
npm run dev
```

---

## Testar MedGemma 2

```bash
curl -X POST http://localhost:8000/api/ia/soap \
  -H "Content-Type: application/json" \
  -d '{"queixa": "Paciente de 28 anos, 20 semanas de gestação, refere cefaleia e edema em MMII"}'
```

---

## Produção (VPS / Railway / Fly.io)

1. Configure `FRONTEND_URL` e `NEXTAUTH_URL` com o domínio real
2. Use um proxy reverso (Nginx/Caddy) na frente
3. `TC_PROVIDER=jitsi` → aponte `JITSI_URL` para o subdomínio do Jitsi
4. Habilite HTTPS (Let's Encrypt via Caddy: `tls {email}`))
5. `JITSI_ENABLE_AUTH=1` em produção
