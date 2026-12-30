import os
from secrets import compare_digest
from threading import Lock
from typing import Annotated, Literal

import numpy as np
import onnxruntime as ort
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from tokenizers import Tokenizer

VERSION = "e5-small-q8-761b726d"
router = APIRouter()
lock = Lock()
model = None


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    modelVersion: Literal["e5-small-q8-761b726d"]
    texts: list[Annotated[str, Field(min_length=1, max_length=512)]] = Field(
        min_length=1, max_length=16
    )
    kind: Literal["query", "passage"] = "passage"


class Encoder:
    def __init__(self, root):
        self.tokenizer = Tokenizer.from_file(f"{root}/tokenizer.json")
        self.tokenizer.enable_truncation(max_length=128)
        self.tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(
            f"{root}/model_quantized.onnx", options, providers=["CPUExecutionProvider"]
        )

    def encode(self, batch):
        tokens = self.tokenizer.encode_batch([f"{batch.kind}: {t}" for t in batch.texts])
        ids = np.array([t.ids for t in tokens], dtype=np.int64)
        mask = np.array([t.attention_mask for t in tokens], dtype=np.int64)
        args = dict(input_ids=ids, attention_mask=mask, token_type_ids=np.zeros_like(ids))
        states = self.session.run(None, {i.name: args[i.name] for i in self.session.get_inputs()})[0]
        means = (states * mask[..., None]).sum(1) / mask.sum(1, keepdims=True)
        vectors = means / np.linalg.norm(means, axis=1, keepdims=True)
        if vectors.shape != (len(tokens), 384) or not np.isfinite(vectors).all():
            raise HTTPException(503, "invalid embedding")
        return vectors.tolist()


@router.post("/v1/embeddings/batch")
def embed(batch: Batch, authorization: str = Header("")):
    global model
    token = os.getenv("AI_SERVICE_TOKEN")
    if not token or not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401)
    if os.getenv("SEARCH_HYBRID") != "true":
        raise HTTPException(503)
    with lock:
        if model is None:
            try:
                model = Encoder(os.getenv("MODEL_DIR", "/models/e5"))
            except Exception:
                raise HTTPException(503, "model unavailable") from None
        return dict(modelVersion=VERSION, dims=384, vectors=model.encode(batch))
