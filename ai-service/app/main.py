from . import embeddings, ocr, forecast
from fastapi import FastAPI

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


app.include_router(embeddings.router)
app.include_router(ocr.router)
app.include_router(forecast.router)


@app.get("/healthz")
def health():
    return {"status": "ok"}


@app.get("/readyz")
def readiness():
    return {"status": "ready", "models": [embeddings.VERSION] if embeddings.model else []}
