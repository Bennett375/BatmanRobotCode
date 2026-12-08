"""Local server for the Batman 3D Autonomous Studio.

Serves the repository like ``python -m http.server`` did, and adds the write
endpoints the planner needs so saved routines can land straight in the robot's
``static`` folder:

- ``GET /static/<routine>.auton.json``    read a robot routine
- ``POST /static/<routine>.auton.json``   write a robot routine (the library saves here)
- ``DELETE /static/<routine>.auton.json`` remove a robot routine

Routine file names are restricted to simple ``*.auton.json`` names inside the
repository's ``static`` folder; writes only ever target that folder.
"""

import json
import mimetypes
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

PORT = 18765
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STATIC_DIR = os.path.join(ROOT, "static")
ROUTINE_FILE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.auton\.json$")


def resolve_static(name):
    """Return a safe absolute path inside static/, or None when the name is invalid."""
    if not ROUTINE_FILE.match(name):
        return None
    return os.path.realpath(os.path.join(STATIC_DIR, name))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), fmt % args))

    def send_bytes(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def static_target(self, parsed):
        """Map a request path to a routine file inside static/, or None when invalid."""
        if not parsed.path.startswith("/static/"):
            return None
        name = unquote(parsed.path[len("/static/"):])
        file_path = resolve_static(name)
        if not file_path or not file_path.startswith(os.path.realpath(STATIC_DIR) + os.sep):
            return None
        return file_path

    def redirect(self, status, location):
        self.send_response(status)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if path.startswith("/static/"):
            file_path = self.static_target(parsed)
            safe = file_path and file_path.startswith(os.path.realpath(STATIC_DIR) + os.sep) and os.path.isfile(file_path)
            if not safe:
                self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
                return
            with open(file_path, "rb") as handle:
                self.send_bytes(200, handle.read(), "application/json; charset=utf-8")
            return
        if path in ("", "/"):
            self.redirect(302, "/tools/auton-designer/")
            return
        relative = path.lstrip("/")
        file_path = os.path.realpath(os.path.join(ROOT, relative))
        root_real = os.path.realpath(ROOT)
        if file_path != root_real and not file_path.startswith(root_real + os.sep):
            self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
            return
        if os.path.isdir(file_path):
            if not path.endswith("/"):
                self.redirect(301, path + "/")
                return
            file_path = os.path.join(file_path, "index.html")
        if not os.path.isfile(file_path):
            self.send_bytes(404, b"Not found", "text/plain; charset=utf-8")
            return
        content_type = mimetypes.guess_type(file_path)[0] or "application/octet-stream"
        with open(file_path, "rb") as handle:
            self.send_bytes(200, handle.read(), content_type)

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        file_path = self.static_target(parsed) if parsed.path.startswith("/static/") else None
        if parsed.path.startswith("/static/") and not file_path:
            self.send_json(400, {"error": "Invalid routine file name."})
            return
        if not file_path:
            self.send_response(405)
            self.send_header("Allow", "GET, HEAD, POST, DELETE")
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length > 0 else b""
            with open(file_path, "wb") as handle:
                handle.write(body)
            self.send_json(200, {"ok": True})
        except OSError:
            self.send_response(500)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "0")
            self.end_headers()

    def do_DELETE(self):
        parsed = urlparse(self.path)
        file_path = self.static_target(parsed) if parsed.path.startswith("/static/") else None
        if parsed.path.startswith("/static/") and not file_path:
            self.send_json(400, {"error": "Invalid routine file name."})
            return
        if not file_path:
            self.send_response(405)
            self.send_header("Allow", "GET, HEAD, POST, DELETE")
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        try:
            os.unlink(file_path)
        except OSError:
            pass
        self.send_json(200, {"ok": True})

    def do_PUT(self):
        self.send_response(405)
        self.send_header("Allow", "GET, HEAD, POST, DELETE")
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", "0")
        self.end_headers()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
