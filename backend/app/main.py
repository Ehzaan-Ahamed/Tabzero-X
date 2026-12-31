"""TABZERO X — Enterprise FastAPI Application Entrypoint."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import (
    admin,
    analytics,
    auth,
    automations,
    browser,
    collections,
    developer,
    integrations,
    reading,
    research,
    resources,
    sessions,
    teams,
    workspaces,
)
from app.core.config import get_settings
from app.core.rate_limit import RateLimiter
from app.db.base import Base
from app.db.session import engine

settings = get_settings()
rate_limiter = RateLimiter(max_requests=settings.rate_limit_requests_per_minute, window_seconds=60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure schema exists for local quickstarts; production uses `alembic upgrade head`.
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="TABZERO X API",
    version="1.0.0",
    description=(
        "Deterministic Enterprise Browser Intelligence, Research Organization, and Knowledge Management API. "
        "Zero AI, zero ML, zero LLM dependencies."
    ),
    lifespan=lifespan,
)

# CORS — restrict origins explicitly; allow chrome-extension origins via regex in dev/enterprise setups.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"^chrome-extension://.*$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-RateLimit-Remaining", "Content-Disposition"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Skip rate limiting on health check & OPTIONS preflight
    if request.method != "OPTIONS" and request.url.path != "/health":
        client_ip = request.client.host if request.client else "unknown"
        allowed, remaining, reset = rate_limiter.allow(client_ip)
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Retry shortly."},
                headers={"Retry-After": str(reset), "X-RateLimit-Remaining": "0"},
            )
        response: Response = await call_next(request)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
    else:
        response = await call_next(request)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/health", tags=["Health"])
def health_check():
    return {"status": "ok", "service": "tabzero-x-api", "version": "1.0.0", "ai_enabled": False}


prefix = settings.api_v1_prefix
app.include_router(auth.router, prefix=prefix)
app.include_router(workspaces.router, prefix=prefix)
app.include_router(browser.router, prefix=prefix)
app.include_router(sessions.router, prefix=prefix)
app.include_router(resources.router, prefix=prefix)
app.include_router(collections.router, prefix=prefix)
app.include_router(research.router, prefix=prefix)
app.include_router(reading.router, prefix=prefix)
app.include_router(teams.router, prefix=prefix)
app.include_router(automations.router, prefix=prefix)
app.include_router(integrations.router, prefix=prefix)
app.include_router(analytics.router, prefix=prefix)
app.include_router(developer.router, prefix=prefix)
app.include_router(admin.router, prefix=prefix)
