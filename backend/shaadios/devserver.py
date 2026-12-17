"""Run the Lambda handler behind a plain HTTP server when Docker/SAM is unavailable.

    python -m shaadios.devserver --port 3000

It builds the same API Gateway proxy event that `sam local start-api` sends, so
the browser talks to identical code either way. Local development only.
"""

from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .api import lambda_handler


class Handler(BaseHTTPRequestHandler):
    def _handle(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8") if length else None
        path = self.path.split("?", 1)[0]
        res = lambda_handler({"httpMethod": self.command, "path": path, "body": body,
                              "requestContext": {}})
        payload = res.get("body", "").encode("utf-8")
        self.send_response(res["statusCode"])
        for k, v in res.get("headers", {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = do_PATCH = do_OPTIONS = _handle

    def log_message(self, *args) -> None:  # the handler already logs a clean line
        pass


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--seed", help="Seed (replace) this event file at startup. Local use only.")
    parser.add_argument("--copies", default="",
                        help="Comma-separated extra event IDs seeded from the same file (isolated test weddings).")
    args = parser.parse_args()
    if args.seed:
        import json
        from pathlib import Path

        from . import service
        data = json.loads(Path(args.seed).read_text(encoding="utf-8"))
        for event_id in [data["eventId"], *[c for c in args.copies.split(",") if c]]:
            v = service.seed({**data, "eventId": event_id}, replace=True)
            print(f"seeded {v['eventId']} at revision {v['revision']}", flush=True)
    print(f"ShaadiOS local API on http://{args.host}:{args.port} (local demo, not production)", flush=True)
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
