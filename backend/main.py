import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg2 import OperationalError
from starlette.concurrency import run_in_threadpool
from routers import auth, transcription, ambulances, dispatch, emergencies
from services.accounts import require_operator
from services.notifications import callback_url, process_next_notification
from services.postgres import transaction
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()
frontend_origins = os.environ.get("SARS_FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
logger = logging.getLogger(__name__)


def check_database():
    with transaction() as cursor:
        cursor.execute("SELECT to_regclass('whatsapp_attempts') AS attempts")
        if not cursor.fetchone()["attempts"]:
            raise RuntimeError("Apply SARS migrations with python migrate.py before starting the backend.")


async def deliver_notifications(stop):
    while not stop.is_set():
        try:
            if await run_in_threadpool(process_next_notification):
                continue
        except Exception as error:
            logger.error("WhatsApp queue processing failed (%s)", type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(), timeout=1)
        except asyncio.TimeoutError:
            pass


@asynccontextmanager
async def lifespan(app):
    callback_url("startup-check")
    await run_in_threadpool(check_database)
    stop = asyncio.Event()
    worker = asyncio.create_task(deliver_notifications(stop))
    try:
        yield
    finally:
        stop.set()
        await worker

app = FastAPI(
    title="SARS - Smart Ambulance Routing System",
    description="AI-powered ambulance dispatch and routing system",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in frontend_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router, prefix="/api/auth", tags=["Accounts"])
app.include_router(transcription.router, prefix="/api/transcription", tags=["Transcription"], dependencies=[Depends(require_operator)])
app.include_router(ambulances.router, prefix="/api/ambulances", tags=["Ambulances"])
app.include_router(dispatch.router, prefix="/api/dispatch", tags=["Dispatch"])
app.include_router(emergencies.router, prefix="/api/emergencies", tags=["Emergencies"], dependencies=[Depends(require_operator)])


@app.exception_handler(OperationalError)
async def database_unavailable(request: Request, error: OperationalError):
    return JSONResponse(status_code=503, content={"detail": "The operational database is unavailable"})

@app.get("/")
async def root():
    return {
        "message": "SARS API - Smart Ambulance Routing System",
        "version": "1.0.0",
        "status": "operational"
    }

@app.get("/api/health")
def health_check():
    check_database()
    return {
        "status": "healthy",
        "service": "SARS Backend API"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
