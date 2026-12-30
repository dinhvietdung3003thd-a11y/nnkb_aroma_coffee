FROM python:3.11-slim
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-vie tesseract-ocr-eng fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
ENV OMP_THREAD_LIMIT=2
COPY ai-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY ai-service/app app
RUN mkdir /invoices && chown 1000:1000 /invoices
USER 10001
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
