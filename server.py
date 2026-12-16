"""
BBI COST STUDIO R&D - Local Web & Separated CSV Data Server
Zero-dependency Python 3 server that serves the web app, reads/writes the
separated material CSV files in ./data/, stores uploaded images in ./uploads/,
and persists projects, master settings, tasks, bugs, and audit logs in ./data/db.json.
"""

from __future__ import annotations

import argparse
import base64
import http.server
import json
import mimetypes
import os
import re
import socketserver
import threading
import time
import urllib.parse
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = BASE_DIR / "uploads"
DB_FILE = DATA_DIR / "db.json"

MATERIAL_CSV_MAP = {
    "accessories": DATA_DIR / "DATA aksesories.csv",
    "pipes": DATA_DIR / "DATA PIPA ALU-IRON-SS.csv",
    "weaving": DATA_DIR / "DATA SYNTETIC - ROPE profil.csv",
}

LOCK = threading.Lock()


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def safe_write_text(path: Path, content: str) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, path)


class BBIRequestHandler(http.server.BaseHTTPRequestHandler):
    server_version = "BBICostStudio/1.0"

    def log_message(self, format: str, *args) -> None:
        # Concise console logging
        print(f"[{self.log_date_time_string()}] {format % args}")

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_text(self, status: int, text: str, content_type: str = "text/plain; charset=utf-8") -> None:
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_body_bytes(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0") or "0")
        return self.rfile.read(length) if length > 0 else b""

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path == "/api/health":
            self.send_json(200, {"ok": True, "mode": "python-local", "csvFiles": list(MATERIAL_CSV_MAP.keys())})
            return

        if path.startswith("/api/materials/"):
            mat_key = path.removeprefix("/api/materials/").strip("/")
            csv_path = MATERIAL_CSV_MAP.get(mat_key)
            if not csv_path:
                self.send_json(404, {"error": f"Unknown material dataset: {mat_key}"})
                return
            if not csv_path.exists():
                self.send_text(200, "", "text/csv; charset=utf-8")
                return
            content = csv_path.read_text(encoding="utf-8-sig", errors="replace")
            self.send_text(200, content, "text/csv; charset=utf-8")
            return

        if path == "/api/db":
            with LOCK:
                if not DB_FILE.exists():
                    self.send_json(200, {"initialized": False, "data": None})
                    return
                try:
                    data = json.loads(DB_FILE.read_text(encoding="utf-8"))
                    self.send_json(200, {"initialized": True, "data": data})
                except Exception as exc:
                    self.send_json(500, {"error": str(exc)})
            return

        # Serve static files
        if path == "/" or path == "":
            rel = "index.html"
        else:
            rel = path.lstrip("/")

        target = (BASE_DIR / rel).resolve()
        try:
            target.relative_to(BASE_DIR.resolve())
        except ValueError:
            self.send_json(403, {"error": "Forbidden"})
            return

        if not target.exists() or not target.is_file():
            self.send_json(404, {"error": "Not found"})
            return

        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix.lower() == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix.lower() == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix.lower() == ".html":
            mime = "text/html; charset=utf-8"
        elif target.suffix.lower() == ".csv":
            mime = "text/csv; charset=utf-8"
        elif not mime:
            mime = "application/octet-stream"

        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_PUT(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path.startswith("/api/materials/"):
            mat_key = path.removeprefix("/api/materials/").strip("/")
            csv_path = MATERIAL_CSV_MAP.get(mat_key)
            if not csv_path:
                self.send_json(404, {"error": f"Unknown material dataset: {mat_key}"})
                return
            try:
                payload = json.loads(self.read_body_bytes().decode("utf-8"))
                csv_text = payload.get("csv", "")
                with LOCK:
                    safe_write_text(csv_path, csv_text)
                self.send_json(200, {"ok": True, "file": csv_path.name})
            except Exception as exc:
                self.send_json(400, {"error": str(exc)})
            return

        if path == "/api/db":
            try:
                payload = json.loads(self.read_body_bytes().decode("utf-8"))
                with LOCK:
                    safe_write_text(DB_FILE, json.dumps(payload, ensure_ascii=False, indent=2))
                self.send_json(200, {"ok": True})
            except Exception as exc:
                self.send_json(400, {"error": str(exc)})
            return

        self.send_json(404, {"error": "Endpoint not found"})

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path)

        if path == "/api/upload":
            try:
                payload = json.loads(self.read_body_bytes().decode("utf-8"))
                data_url = payload.get("dataUrl", "")
                raw_name = payload.get("filename", "image.jpg")
                match = re.match(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", data_url, re.DOTALL)
                if not match:
                    self.send_json(400, {"error": "Invalid image dataUrl"})
                    return
                mime_type, b64_data = match.groups()
                ext_map = {
                    "image/jpeg": ".jpg",
                    "image/jpg": ".jpg",
                    "image/png": ".png",
                    "image/webp": ".webp",
                }
                ext = ext_map.get(mime_type.lower(), ".jpg")
                stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", Path(raw_name).stem)[:40] or "img"
                out_name = f"{int(time.time() * 1000)}_{stem}{ext}"
                out_path = UPLOADS_DIR / out_name
                out_path.write_bytes(base64.b64decode(b64_data))
                self.send_json(200, {"ok": True, "url": f"/uploads/{out_name}"})
            except Exception as exc:
                self.send_json(400, {"error": str(exc)})
            return

        self.send_json(404, {"error": "Endpoint not found"})


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def main() -> None:
    parser = argparse.ArgumentParser(description="BBI Cost Studio R&D Server")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()

    ensure_dirs()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), BBIRequestHandler)
    print(f"BBI Cost Studio R&D running at http://127.0.0.1:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        server.server_close()


if __name__ == "__main__":
    main()
