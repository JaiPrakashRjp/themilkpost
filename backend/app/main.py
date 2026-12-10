import asyncio
import logging
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError

from app.api.v1 import admin, auth, customer, milkman, notifications, public
from app.core.config import get_settings
from app.services import daily

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("app")

# Windows has no WebP entry, so the packet pictures would be served as text/plain.
mimetypes.add_type("image/webp", ".webp")

settings = get_settings()


async def _daily_supply_loop() -> None:
    """Every minute, places the orders of daily supplies whose day has just closed (see services/daily.py)."""
    while True:
        try:
            await asyncio.to_thread(daily.run_once)
        except Exception:
            log.exception("Daily supply pass failed")
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(_daily_supply_loop()) if settings.daily_supply_enabled else None
    yield
    if task:
        task.cancel()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntegrityError)
def integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
    log.warning("Database conflict on %s %s: %s", request.method, request.url.path, exc.orig)
    return JSONResponse(status_code=409, content={"detail": "This conflicts with an existing record."})


@app.exception_handler(Exception)
def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    # The full error goes to the log; the person gets a calm message.
    log.exception("Unexpected error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again."})


API = "/api/v1"
for router in (auth.router, public.router, customer.router, milkman.router, admin.router, notifications.router):
    app.include_router(router, prefix=API)

# Pictures that ship with the catalogue (the Nandini packets). Mounted first: the more specific path must win.
app.mount("/media/catalog", StaticFiles(directory=Path(__file__).parent / "seed_data" / "images"), name="catalog")

# Packet pictures uploaded by the admin.
_media = Path(settings.storage_dir)
_media.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=_media), name="media")


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
