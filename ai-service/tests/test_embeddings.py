from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import embeddings
from app.main import app

client = TestClient(app)
url = "/v1/embeddings/batch"
body = dict(modelVersion=embeddings.VERSION, texts=["Cà phê sữa", "Trà đào"])
headers = {"Authorization": "Bearer test-only"}
root = Path(__file__).resolve().parents[2] / ".local/models/e5"


def test_private(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "test-only")
    monkeypatch.setenv("SEARCH_HYBRID", "false")
    assert client.post(url, json=body).status_code == 401
    assert client.post(url, json=body, headers=headers).status_code == 503
    for bad in [dict(modelVersion="other"), dict(texts=["a"] * 17), dict(path="url")]:
        assert client.post(url, json=body | bad, headers=headers).status_code == 422


@pytest.mark.skipif(not (root / "model_quantized.onnx").exists(), reason="run scripts/model.ps1")
def test_model(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "test-only")
    monkeypatch.setenv("SEARCH_HYBRID", "true")
    monkeypatch.setenv("MODEL_DIR", str(root))
    monkeypatch.setattr(embeddings, "model", None)
    a, b = [client.post(url, json=body, headers=headers).json() for _ in range(2)]
    assert a == b and a["dims"] == 384
    vectors = np.array(a["vectors"])
    assert vectors.shape == (2, 384)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1)
    assert vectors[0] @ vectors[1] < 0.999
