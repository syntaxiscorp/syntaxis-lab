"""Cliente de Claude con modelo y esfuerzo configurables.

La API key vive solo en memoria del proceso (o en la variable de entorno ANTHROPIC_API_KEY).
Nunca se escribe a disco ni se devuelve al frontend.
"""
from __future__ import annotations

import base64
import io
import json
import os
import re
import time

import anthropic
from PIL import Image

MODELOS = [
    {"id": "claude-opus-5-5", "nombre": "Claude Opus 5.5"},
    {"id": "claude-sonnet-5-5", "nombre": "Claude Sonnet 5.5"},
    {"id": "claude-haiku-5-5", "nombre": "Claude Haiku 5.5"},
    {"id": "claude-fable-5-2", "nombre": "Claude Fable 5.2"},
]
ESFUERZOS = ["low", "medium", "high", "xhigh", "max"]
# Modelos que aceptan el fallback del lado del servidor ante un rechazo de seguridad
CON_FALLBACK = {"claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"}


class Settings:
    def __init__(self) -> None:
        self.model = os.environ.get("EDP_MODEL", "claude-opus-5-5")
        self.effort = os.environ.get("EDP_EFFORT", "medium")
        self._key = os.environ.get("ANTHROPIC_API_KEY") or None
        self.key_source = "entorno" if self._key else None
        self._client = None

    def set_key(self, key: str | None) -> None:
        self._key = (key or "").strip() or None
        self.key_source = "panel" if self._key else None
        self._client = None

    @property
    def has_key(self) -> bool:
        return bool(self._key)

    def client(self) -> anthropic.Anthropic:
        if not self._key:
            raise RuntimeError("Sin API key")
        if self._client is None:
            self._client = anthropic.Anthropic(api_key=self._key, max_retries=2, timeout=180)
        return self._client

    def public(self) -> dict:
        return {"model": self.model, "effort": self.effort, "has_key": self.has_key,
                "key_source": self.key_source, "modelos": MODELOS, "esfuerzos": ESFUERZOS, "vivo": vivo()}


URL_FIREBASE = re.compile(r"^https://[a-z0-9-]+(\.[a-z0-9-]+\.firebasedatabase\.app|\.firebaseio\.com)$")


def vivo() -> dict | None:
    """Avances en vivo (Firebase Realtime Database): solo se entrega la URL pública de la base."""
    url = os.getenv("FIREBASE_DATABASE_URL", "").rstrip("/")
    return {"databaseURL": url} if URL_FIREBASE.match(url) else None


SETTINGS = Settings()


def image_block(raw: bytes) -> dict:
    """Reduce la foto a 1568 px de lado mayor y la manda como JPEG base64."""
    im = Image.open(io.BytesIO(raw))
    im = im.convert("RGB")
    im.thumbnail((1568, 1568))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                         "data": base64.b64encode(buf.getvalue()).decode()}}


def _create(**kw):
    c = SETTINGS.client()
    if SETTINGS.model in CON_FALLBACK:
        try:
            return c.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kw)
        except anthropic.BadRequestError as e:  # la cuenta o el modelo no aceptan fallbacks: se reintenta sin ellos
            if "fallback" not in str(e).lower():
                raise
    return c.messages.create(**kw)


def call(system: str, content: list | str, schema: dict | None = None, max_tokens: int = 16000,
         history: list | None = None) -> tuple[str | dict, dict]:
    """Una llamada a Claude. Devuelve (texto o JSON, metadatos para mostrar en la UI)."""
    messages = list(history or []) + [{"role": "user", "content": content}]
    output_config: dict = {"effort": SETTINGS.effort}
    if schema:
        output_config["format"] = {"type": "json_schema", "schema": schema}
    t0 = time.time()
    resp = _create(model=SETTINGS.model, max_tokens=max_tokens, system=system,
                   thinking={"type": "adaptive"}, output_config=output_config, messages=messages)
    meta = {"modelo": getattr(resp, "model", SETTINGS.model), "esfuerzo": SETTINGS.effort,
            "segundos": round(time.time() - t0, 1),
            "tokens_entrada": resp.usage.input_tokens, "tokens_salida": resp.usage.output_tokens}
    if resp.stop_reason == "refusal":
        raise RuntimeError("El modelo declinó la solicitud")
    text = "".join(b.text for b in resp.content if b.type == "text")
    if schema:
        return json.loads(text), meta
    return text, meta


def _stream(**kw):
    c = SETTINGS.client()
    if SETTINGS.model in CON_FALLBACK:
        return c.beta.messages.stream(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kw)
    return c.messages.stream(**kw)


def stream_text(system: str, messages: list, max_tokens: int = 16000):
    """Llamada con streaming. Va entregando ('delta', texto_acumulado) y al final ('done', texto, meta)."""
    kw = dict(model=SETTINGS.model, max_tokens=max_tokens, system=system, thinking={"type": "adaptive"},
              output_config={"effort": SETTINGS.effort}, messages=messages)
    t0 = time.time()
    try:
        cm = _stream(**kw)
        stream = cm.__enter__()
    except anthropic.BadRequestError as e:
        if "fallback" not in str(e).lower():
            raise
        cm = SETTINGS.client().messages.stream(**kw)
        stream = cm.__enter__()
    try:
        acc = ""
        for chunk in stream.text_stream:
            acc += chunk
            yield ("delta", acc)
        final = stream.get_final_message()
    finally:
        cm.__exit__(None, None, None)
    if final.stop_reason == "refusal":
        raise RuntimeError("El modelo declinó la solicitud")
    meta = {"modelo": getattr(final, "model", SETTINGS.model), "esfuerzo": SETTINGS.effort,
            "segundos": round(time.time() - t0, 1),
            "tokens_entrada": final.usage.input_tokens, "tokens_salida": final.usage.output_tokens}
    yield ("done", acc, meta)
