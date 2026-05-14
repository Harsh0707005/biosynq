#!/usr/bin/env python3
"""
Post-deploy completion email via Resend (used by deploy.sh).

Requires Cloudflare-friendly headers (User-Agent) — see scripts/test-resend.py.

Environment:
  RESEND_API_KEY     — required (caller should skip if unset)
  DEPLOY_NOTIFY_TS   — ISO-ish timestamp string for the email body
  RESEND_DEPLOY_FROM — optional, default info@uveraa.com
  RESEND_DEPLOY_TO   — optional, comma-separated, default harshmaster07705@gmail.com
"""

from __future__ import annotations

import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

USER_AGENT = "uveraa-deploy-script/1.0"


def main() -> int:
    key = os.environ.get("RESEND_API_KEY", "").strip()
    if not key:
        return 0

    ts = os.environ.get("DEPLOY_NOTIFY_TS", "").strip() or "(unknown time)"
    from_addr = os.environ.get("RESEND_DEPLOY_FROM", "info@uveraa.com").strip()
    to_raw = os.environ.get("RESEND_DEPLOY_TO", "harshmaster07705@gmail.com")
    to_list = [x.strip() for x in to_raw.split(",") if x.strip()]
    if not to_list:
        print("deploy-resend-notify: RESEND_DEPLOY_TO resolved empty; skipping", file=sys.stderr)
        return 1

    payload = {
        "from": from_addr,
        "to": to_list,
        "subject": "Uveraa deployment completed",
        "text": f"Production deployment finished successfully at {ts}.",
    }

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
                print(f"deploy.sh: Resend HTTP {code}: {body}", file=sys.stderr)
                return 1
            return 0
    except HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        print(f"deploy.sh: Resend HTTP {e.code}: {err_body}", file=sys.stderr)
        return 1
    except URLError as e:
        print(f"deploy.sh: Resend request failed: {e}", file=sys.stderr)
        return 1
    except OSError as e:
        print(f"deploy.sh: Resend request failed: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
