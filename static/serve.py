"""Tiny dev server: serves this folder and proxies /api/* to the Flask backend (default http://127.0.0.1:5000)."""
import http.server, urllib.request, urllib.error, os, sys
BACKEND = os.environ.get("BACKEND", "http://127.0.0.1:5000")
PORT = int(os.environ.get("PORT", 8000))

class H(http.server.SimpleHTTPRequestHandler):
    def _proxy(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)) or None
        hdrs = {k: v for k, v in self.headers.items() if k.lower() not in ("host", "content-length")}
        req = urllib.request.Request(BACKEND + self.path, data=body, headers=hdrs, method=self.command)
        try:
            r = urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:
            r = e
        data = r.read()
        self.send_response(r.status if hasattr(r, "status") else r.code)
        for k, v in r.headers.items():
            if k.lower() not in ("transfer-encoding", "connection", "content-length"):
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        if self.path.startswith("/static/"):
            self.path = "/" + self.path[len("/static/"):]
        return super().do_GET()
    def do_POST(self): self._proxy()
    def do_PUT(self): self._proxy()
    def do_DELETE(self): self._proxy()

if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f"Frontend on http://127.0.0.1:{PORT}  ->  backend {BACKEND}")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
