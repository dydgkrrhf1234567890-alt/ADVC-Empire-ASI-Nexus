import logging
from fastapi import FastAPI
from contextlib import asynccontextmanager
from core.scheduler import start_scheduler, stop_scheduler
from api.v1.health import router as health_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler()
    yield
    stop_scheduler()

app = FastAPI(title="Aether Chronos Engine", lifespan=lifespan)
app.include_router(health_router, prefix="/api/v1")
