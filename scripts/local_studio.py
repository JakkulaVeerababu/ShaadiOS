"""Start the local wedding demo and its API, preserving saved plans."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
EVENT = "winter-wedding-demo"
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def ready(api: str, ui: str) -> bool:
    try:
        with HTTP.open(f"{api}/events/{EVENT}", timeout=2) as response:
            if json.load(response).get("eventId") != EVENT:
                return False
        with HTTP.open(ui, timeout=2) as response:
            page = response.read(8192)
            return b"ShaadiOS" in page and b"/src/main.tsx" in page
    except (OSError, ValueError, AttributeError):
        return False


def in_use(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.35):
            return True
    except OSError:
        return False


def launch(open_browser: bool, api_port: int = 3000, ui_port: int = 5173,
           store: Path = ROOT / ".local" / "reception-studio.json") -> None:
    api = f"http://127.0.0.1:{api_port}"
    ui = f"http://localhost:{ui_port}/"
    url = ui + "#welcome"
    owned = []
    try:
        if in_use("localhost", ui_port) or in_use("127.0.0.1", api_port):
            if not ready(api, ui):
                raise RuntimeError(f"Port {ui_port} or {api_port} is busy. Close the conflicting app and retry.")
            print("Reopening the running ShaadiOS session.")
        else:
            node = shutil.which("node")
            vite = ROOT / "web" / "node_modules" / "vite" / "bin" / "vite.js"
            if not node or not vite.exists():
                raise RuntimeError("Install Node.js and run npm ci in the web folder first.")
            store.parent.mkdir(parents=True, exist_ok=True)
            env = dict(os.environ, SHAADIOS_STORE="file", SHAADIOS_FILE=str(store),
                       SHAADIOS_LOCAL="1", SHAADIOS_CORS_ORIGIN=ui.rstrip("/"),
                       SHAADIOS_MESSAGING="0", AWS_EC2_METADATA_DISABLED="true",
                       VITE_API_URL=api, VITE_BROWSER_DEMO="0", VITE_EVENT_ID=EVENT,
                       VITE_COGNITO_DOMAIN="", VITE_COGNITO_CLIENT_ID="", VITE_COGNITO_REDIRECT_URI="")
            subprocess.run([sys.executable, "scripts/seed.py", "--if-missing"],
                           cwd=ROOT, env=env, check=True)
            owned.append(subprocess.Popen(
                [sys.executable, "-m", "shaadios.devserver", "--port", str(api_port)],
                cwd=ROOT / "backend", env=env))
            owned.append(subprocess.Popen(
                [node, str(vite), "--host", "localhost", "--port", str(ui_port), "--strictPort"],
                cwd=ROOT / "web", env=env))
            deadline = time.monotonic() + 40
            while not ready(api, ui):
                if time.monotonic() > deadline or any(p.poll() is not None for p in owned):
                    raise RuntimeError("Could not start ShaadiOS. Check the errors above and the README setup steps.")
                time.sleep(0.3)
        print(f"Open {url}", flush=True)
        if open_browser:
            webbrowser.open(url)
        if owned:
            print("Keep this window open. Press Ctrl+C to stop ShaadiOS.", flush=True)
            while all(p.poll() is None for p in owned):
                time.sleep(0.5)
            raise RuntimeError("A ShaadiOS service stopped unexpectedly.")
    finally:
        for p in reversed(owned):
            if p.poll() is None:
                p.terminate()
            try:
                p.wait(timeout=4)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true")
    try:
        launch(not parser.parse_args().no_browser)
    except KeyboardInterrupt:
        print("ShaadiOS stopped.")
    except (OSError, RuntimeError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
