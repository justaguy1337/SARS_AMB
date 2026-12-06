from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import auth, transcription, ambulances, dispatch, emergencies
from services.accounts import require_operator
from dotenv import load_dotenv
import os

# Load environment variables from .env file
load_dotenv()
frontend_origins = os.environ.get("SARS_FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")

app = FastAPI(
    title="SARS - Smart Ambulance Routing System",
    description="AI-powered ambulance dispatch and routing system",
    version="1.0.0"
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

@app.get("/")
async def root():
    return {
        "message": "SARS API - Smart Ambulance Routing System",
        "version": "1.0.0",
        "status": "operational"
    }

@app.get("/api/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "SARS Backend API"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
