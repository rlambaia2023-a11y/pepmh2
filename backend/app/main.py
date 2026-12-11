from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import prontuario, ia, prenatal, tego, agenda, teleconsulta
from app.migrate import run_migrations


@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_migrations()
    yield


app = FastAPI(
    title="PEPMH2 API",
    description="Backend especializado GO com Gemini 2.0 Flash",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3003",
        "https://pepmh2.vercel.app",
        "https://pepmh2.mhcuidar.com.br",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(prontuario.router, prefix="/api/prontuario", tags=["prontuário"])
app.include_router(prenatal.router, prefix="/api/prenatal", tags=["pré-natal"])
app.include_router(tego.router, prefix="/api/tego", tags=["TEGO"])
app.include_router(ia.router, prefix="/api/ia", tags=["IA clínica"])
app.include_router(agenda.router, prefix="/api/agenda", tags=["agenda"])
app.include_router(teleconsulta.router, prefix="/api/teleconsulta", tags=["teleconsulta"])


@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}
