#!/usr/bin/env python3
"""Development server for Dovetail Designer.

Serves the repository and, at http://localhost:8000/, a test page that
wraps dovetail.html in a minimal page (standing in for the site's page
template).  It loads the built script (scripts/, as on the site), which is
rebuilt from src/ first if anything has changed (see tools/build.py).

http://localhost:8000/?dev loads the unbundled modules from src/ instead,
which is easier for debugging (no build needed).

Uses only the Python standard library (and tools/build.py's requirements).

    python3 tools/serve.py [port]
"""
import http.server
import os
import sys
from functools import partial

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BUNDLED_SCRIPT = '<script src="/scripts/dovetail_browserified.min.js"></script>'
DEV_SCRIPT = '<script type="module" src="/src/dovetail.js"></script>'

# A stand-in for the site's page template (the title comes from page.nt)
PAGE = """<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dovetail Designer (development)</title>
<style>
body {{ font-family: sans-serif; max-width: 1100px; margin: 0 auto; padding: 1em; color: #333; }}
</style>
</head>
<body>
<h1>Dovetail Designer</h1>
{content}
{script}
</body>
</html>
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.wasm': 'application/wasm',
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
    }

    def do_GET(self):
        page, _, query = self.path.partition('?')
        if page in ('/', '/index.html'):
            dev = (query.split('&')[0] == 'dev')
            if not dev:
                build.build()
            with open(os.path.join(REPO, 'dovetail.html'), encoding='utf-8') as f:
                body = PAGE.format(content=f.read(), script=(DEV_SCRIPT if dev else BUNDLED_SCRIPT)).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()

    def end_headers(self):
        # Always serve the latest files during development
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, format, *args):
        if os.environ.get('SERVE_QUIET') != '1':
            super().log_message(format, *args)


def main():
    port = int(sys.argv[1]) if (len(sys.argv) > 1) else 8000
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=REPO))
    print(f'Dovetail Designer test page: http://localhost:{port}/')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
