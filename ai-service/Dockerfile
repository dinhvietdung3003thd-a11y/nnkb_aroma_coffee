# syntax=docker/dockerfile:1
FROM python:3.11-slim AS runtime
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-vie tesseract-ocr-eng fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
ENV OMP_THREAD_LIMIT=2
COPY ai-service/requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
COPY ai-service/app app
RUN mkdir /invoices && chown 1000:1000 /invoices
USER 10001
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
LABEL org.opencontainers.image.source="https://github.com/dinhvietdung3003thd-a11y/nnkb_aroma_coffee"
