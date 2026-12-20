import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .wardrobe import router as wardrobe_router
from .outfits import router as outfits_router
from .try_on import router as try_on_router
from .stylist import router as stylist_router
from .shopping import router as shopping_router


app = FastAPI(title="Outfit Generator", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv('MOBILE_WEB_ORIGINS', 'http://localhost:8081,http://127.0.0.1:8081').split(',')],
    allow_methods=['GET', 'POST'],
    allow_headers=['Authorization', 'Content-Type'],
)
app.include_router(wardrobe_router)
app.include_router(outfits_router)
app.include_router(try_on_router)
app.include_router(stylist_router)
app.include_router(shopping_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "version": app.version}
