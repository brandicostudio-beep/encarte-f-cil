"""
Servidor local de remoção de fundo com danielgatis/rembg + ZhengPeng7/BiRefNet.
Mantém as sessões ONNX em cache na memória para recortes rápidos e ilimitados.
"""

import base64
import io
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Dict

import requests
from PIL import Image
from rembg import new_session, remove

PORT = int(os.environ.get("REMBG_PORT", "7123"))
ALLOWED_MODELS = {
    "birefnet-general",
    "birefnet-general-lite",
    "isnet-general-use",
    "u2net",
}
_SESSIONS: Dict[str, object] = {}


def get_model_session(model_name: str):
    model = model_name if model_name in ALLOWED_MODELS else "birefnet-general"
    if model not in _SESSIONS:
        _SESSIONS[model] = new_session(model)
    return _SESSIONS[model], model


def decode_image_bytes(src: str) -> bytes:
    src = src.strip()
    if src.startswith("http://") or src.startswith("https://"):
        resp = requests.get(
            src,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
            timeout=20,
        )
        resp.raise_for_status()
        return resp.content

    if src.startswith("data:"):
        _, b64_part = src.split(",", 1)
        return base64.b64decode(b64_part)

    return base64.b64decode(src)


def trim_transparent_margins(png_bytes: bytes) -> bytes:
    img = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


class RembgHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "models": sorted(ALLOWED_MODELS)})
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        if self.path != "/remove":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            body = json.loads(raw.decode("utf-8") or "{}")
            image_src = body.get("imageDataUrl") or ""
            model_req = str(body.get("model") or "birefnet-general").strip()

            if not image_src:
                self._send_json(400, {"ok": False, "error": "imageDataUrl obrigatório"})
                return

            input_bytes = decode_image_bytes(image_src)
            session, model_used = get_model_session(model_req)
            cut_bytes = remove(input_bytes, session=session)
            trimmed_bytes = trim_transparent_margins(cut_bytes)
            b64 = base64.b64encode(trimmed_bytes).decode("ascii")
            self._send_json(
                200,
                {
                    "ok": True,
                    "dataUrl": f"data:image/png;base64,{b64}",
                    "model": model_used,
                },
            )
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), RembgHandler)
    print(f"rembg + BiRefNet server listening on http://127.0.0.1:{PORT}", flush=True)
    server.serve_forever()
