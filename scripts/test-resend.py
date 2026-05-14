#!/usr/bin/env python3
"""
Test Resend email send (same contract as deploy.sh).

Resend returns HTTP 403 error code 1010 if User-Agent is missing — Cloudflare edge
before the API. This script always sends an explicit User-Agent.

Usage (from repo root):
  python3 scripts/test-resend.py
  RESEND_API_KEY=re_xxx python3 scripts/test-resend.py --dry-run

Loads .env from current working directory, then parent of this script, if present.
Explicit environment variables always win over .env values.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

USER_AGENT = "uveraa-test-resend/1.0"


def load_dotenv_files() -> None:
    """Merge RESEND_* from .env without overriding the process environment."""
    candidates = [
        Path.cwd() / ".env",
        Path(__file__).resolve().parent.parent / ".env",
    ]
    seen: set[Path] = set()
    for path in candidates:
        path = path.resolve()
        if path in seen or not path.is_file():
            continue
        seen.add(path)
        for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


def main() -> int:
    parser = argparse.ArgumentParser(description="POST a test email via Resend API")
    parser.add_argument(
        "--from",
        dest="from_addr",
        default=os.environ.get("RESEND_TEST_FROM", "info@uveraa.com"),
        help="From address (must use a verified domain in Resend)",
    )
    parser.add_argument(
        "--to",
        dest="to_addr",
        default=os.environ.get("RESEND_TEST_TO", "harshmaster07705@gmail.com"),
        help="Recipient email",
    )
    parser.add_argument("--subject", default="Uveraa Resend connectivity test")
    parser.add_argument("--dry-run", action="store_true", help="Print payload only; do not POST")
    args = parser.parse_args()

    load_dotenv_files()

    payload = {
        "from": args.from_addr,
        "to": [args.to_addr],
        "subject": args.subject,
        "text": "Resend test from scripts/test-resend.py — if you received this, the API call succeeded.",
    }

    if args.dry_run:
        print(json.dumps({**payload, "Authorization": "(redacted if present)"}, indent=2))
        key = os.environ.get("RESEND_API_KEY", "").strip()
        if not key:
            print("(dry-run: RESEND_API_KEY not set — add to .env or export before a real send)")
        print("(dry-run: no request sent)")
        return 0

    key = os.environ.get("RESEND_API_KEY", "").strip()
    if not key:
        print("error: RESEND_API_KEY is not set (export it or add to .env)", file=sys.stderr)
        return 1

    req = Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )

    try:
        with urlopen(req, timeout=30) as r:
            body = r.read().decode("utf-8", errors="replace")
            code = getattr(r, "status", 200)
            if code not in (200, 201):
                print(f"error: HTTP {code}: {body}", file=sys.stderr)
                return 1
            print(f"ok: HTTP {code}")
            print(body)
            return 0
    except HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        print(f"error: HTTP {e.code}: {err_body}", file=sys.stderr)
        if e.code == 403 and "1010" in err_body:
            print(
                "hint: Resend blocks requests without a User-Agent (Cloudflare 1010). "
                "This script sets User-Agent; if you still see 1010, check for a proxy stripping headers.",
                file=sys.stderr,
            )
        return 1
    except URLError as e:
        print(f"error: request failed: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
