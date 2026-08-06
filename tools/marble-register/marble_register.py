#!/usr/bin/env python3
"""Automated account registration bot for https://marble.worldlabs.ai/worlds.

Creates a fresh temporary mailbox, registers a Firebase Auth account, auto-verifies
the email by reading the verification link out of the inbox, and optionally completes
the Marble onboarding (username) step.

The onboarding step calls POST /api/v1/users:signup which requires a Cloudflare
Turnstile token; without one the API returns {"detail": "CAPTCHA required"}.
Supply --turnstile-token when you have a valid token to complete onboarding.

No third-party dependencies. Requires Python >= 3.8.
"""

import argparse
import json
import random
import re
import socket as _socket
import string
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime

_ORIG_SOCKET = _socket.socket
_OPENER = None
_socks_active = False


def set_proxy(uri=None):
    global _OPENER, _socks_active
    if _socks_active:
        _socket.socket = _ORIG_SOCKET
        _socks_active = False
    _OPENER = None
    if not uri:
        return
    p = urllib.parse.urlsplit(uri)
    host, port, user, password = p.hostname, p.port, p.username, p.password
    scheme = p.scheme.lower()
    if scheme in ("http", "https"):
        proxy_url = (f"http://{user}:{password}@{host}:{port}" if user else f"http://{host}:{port}")
        _OPENER = urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url})
        )
    elif scheme in ("socks5", "socks5h"):
        import socks
        socks.set_default_proxy(socks.SOCKS5, host, port, username=user, password=password)
        _socket.socket = socks.socksocket
        _socks_active = True
    else:
        raise ValueError(f"unsupported proxy scheme: {scheme}")


def load_proxy_pool(source):
    if not source:
        return []
    if "\n" not in source and "," not in source and "://" in source:
        return [source]
    items = re.split(r"[\n,]", source)
    return [i.strip() for i in items if i.strip()]

FIREBASE_API_KEY = "AIzaSyAA88yObUN-0pnXAxcgOrT2exZxFWLW1BI"
IDENTITYTOOLKIT = "https://identitytoolkit.googleapis.com/v1"
MAILTM = "https://api.mail.tm"
MARBLE_API = "https://api.worldlabs.ai"


class BotError(Exception):
    pass


def http(method, url, body=None, headers=None, timeout=60, retries=5):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    if data is not None:
        headers = dict(headers or {})
        headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    last = None
    for attempt in range(retries):
        try:
            if _OPENER is not None:
                with _OPENER.open(req, timeout=timeout) as resp:
                    raw = resp.read().decode("utf-8") or "{}"
                    return resp.status, json.loads(raw)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8") or "{}"
                return resp.status, json.loads(raw)
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8") or "{}"
            try:
                return e.code, json.loads(raw)
            except json.JSONDecodeError:
                return e.code, {"detail": raw}
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
            last = e
            time.sleep(2 + attempt * 2)
    raise BotError(f"network error after {retries} retries: {last}")


def firebase(path, payload):
    url = f"{IDENTITYTOOLKIT}/{path}?key={FIREBASE_API_KEY}"
    _, data = http("POST", url, payload)
    if data.get("error"):
        raise BotError(data["error"].get("message", str(data["error"])))
    return data


def rand_token(n):
    return "".join(random.choices(string.ascii_letters + string.digits, k=n))


def make_mailbox(pool=None):
    pool = pool or [None]
    _, domains = http("GET", f"{MAILTM}/domains")
    if not domains.get("hydra:member"):
        raise BotError("mail.tm reported no usable domains")
    domain = domains["hydra:member"][0]["domain"]

    for fresh in range(10):
        set_proxy(pool[fresh % len(pool)])
        address = f"qa{int(time.time())}@{domain}"
        password = "Xx12345678!"
        try:
            status = 429
            for attempt in range(3):
                status, _ = http("POST", f"{MAILTM}/accounts", {"address": address, "password": password})
                if status in (200, 201):
                    break
                time.sleep(20)
            if status not in (200, 201):
                print(f"    [mailbox] create failed ({status}), cooling down 120s...", flush=True)
                time.sleep(120)
                continue

            print(f"    [mailbox] created {address} (ip={fresh % len(pool)}), settling 40s...", flush=True)
            time.sleep(40)
            token = None
            for attempt in range(8):
                try:
                    _, data = http("POST", f"{MAILTM}/token", {"address": address, "password": password})
                    if data.get("token"):
                        token = data["token"]
                        break
                except (KeyError, BotError):
                    pass
                time.sleep(30)
            if token:
                return address, password, token
            print(f"    [mailbox] token auth failed for {address}, cooling down 120s...", flush=True)
            time.sleep(120)
        except BotError as e:
            print(f"    [mailbox] ip failed ({e}), cooling down 120s...", flush=True)
            time.sleep(120)
    raise BotError("could not obtain a mail.tm access token")


def mailbox_auth(address, password):
    _, data = http("POST", f"{MAILTM}/token", {"address": address, "password": password})
    return data["token"]


def wait_for_verification_link(token, timeout=180, interval=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        _, data = http("GET", f"{MAILTM}/messages", headers={"Authorization": f"Bearer {token}"})
        for msg in data.get("hydra:member", []):
            _, full = http("GET", f"{MAILTM}/messages/{msg['id']}",
                           headers={"Authorization": f"Bearer {token}"})
            text = full.get("text", "")
            m = re.search(
                r"mode=verifyEmail&oobCode=([A-Za-z0-9_\-~.]+)", text.replace("&amp;", "&")
            )
            if m:
                return m.group(1)
        time.sleep(interval)
    return None


def refresh_id_token(refresh_token):
    url = "https://securetoken.googleapis.com/v1/token"
    status, data = http("POST", f"{url}?key={FIREBASE_API_KEY}", {
        "grant_type": "refresh_token",
        "refresh_token": refresh_token,
    })
    if status != 200 or not data.get("id_token"):
        raise BotError(f"refresh token exchange failed: {data.get('error_description') or data}")
    return {
        "id_token": data["id_token"],
        "uid": data.get("user_id"),
        "expires_in": data.get("expires_in"),
    }


def create_api_key(uid, id_token, name="marble-qa"):
    headers = {
        "Authorization": f"Bearer {id_token}",
        "Origin": "https://platform.worldlabs.ai",
        "Referer": "https://platform.worldlabs.ai/api-keys",
    }
    status, data = http("GET", f"{MARBLE_API}/api/v1/developer/users/{uid}", headers=headers)
    if status == 404:
        status, data = http("POST", f"{MARBLE_API}/api/v1/developer/users:signup", {}, headers=headers)
        if status not in (200, 201):
            raise BotError(f"developer user signup failed ({status}): {data}")
    status, data = http("POST", f"{MARBLE_API}/api/v1/developer/users/{uid}/keys", {"name": name}, headers=headers)
    if status not in (200, 201) or not data.get("token"):
        raise BotError(f"create API key failed ({status}): {data}")
    return data["token"]


def delete_api_key(uid, id_token, key_id):
    status, _ = http("DELETE", f"{MARBLE_API}/api/v1/developer/users/{uid}/keys/{key_id}", headers={
        "Authorization": f"Bearer {id_token}",
    })
    return status in (200, 204)


def wait_for_onboarding(uid, id_token, refresh_token, timeout=300, interval=5):
    deadline = time.time() + timeout
    current = id_token
    while time.time() < deadline:
        status, data = http("GET", f"{MARBLE_API}/api/v1/users/{uid}", headers={
            "Authorization": f"Bearer {current}",
        })
        if status == 200 and data.get("username"):
            return data, current
        if status == 401 and refresh_token:
            current = refresh_id_token(refresh_token)["id_token"]
        time.sleep(interval)
    return None, current


def register_one(index, opts):
    email, mailbox_pw, mail_token = make_mailbox(getattr(opts, "proxy_pool_list", None))
    password = opts.password or ("Passw0rd!" + rand_token(10))
    username = opts.username or f"qa_{index}_{rand_token(8).lower()}"

    print(f"    [signup] registering firebase account {email}...", flush=True)
    signup = firebase("accounts:signUp", {
        "returnSecureToken": True,
        "email": email,
        "password": password,
        "clientType": "CLIENT_TYPE_WEB",
    })
    id_token = signup["idToken"]
    uid = signup["localId"]

    print("    [verify] sending verification email...", flush=True)
    firebase("accounts:sendOobCode", {"requestType": "VERIFY_EMAIL", "idToken": id_token})

    print(f"    [verify] waiting for verification email ({opts.timeout}s)...", flush=True)
    oob = wait_for_verification_link(mail_token, timeout=opts.timeout)
    if not oob:
        raise BotError(f"verification email never arrived for {email}")

    firebase("accounts:update", {"oobCode": oob})
    lookup = firebase("accounts:lookup", {"idToken": id_token})
    verified = bool(lookup["users"][0].get("emailVerified"))

    onboarded = False
    onboard_error = None
    if opts.onboard and verified:
        body = {
            "username": username,
            "email": email,
            "display_name": username,
            "turnstile_token": opts.turnstile_token,
        }
        status, data = http("POST", f"{MARBLE_API}/api/v1/users:signup", body,
                            headers={
                                "Authorization": f"Bearer {id_token}",
                                "Origin": "https://marble.worldlabs.ai",
                                "Referer": "https://marble.worldlabs.ai/onboarding",
                            })
        onboarded = status in (200, 201)
        if not onboarded:
            onboard_error = str(data)

    return {
        "email": email,
        "password": password,
        "mailbox_password": mailbox_pw,
        "uid": uid,
        "id_token": id_token,
        "refresh_token": signup.get("refreshToken"),
        "username": username if onboarded else None,
        "email_verified": verified,
        "onboarded": onboarded,
        "onboard_error": onboard_error,
    }


def main():
    ap = argparse.ArgumentParser(
        description="Auto-register accounts on marble.worldlabs.ai",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Rate limits observed on the Marble API: 25 accounts/day, 10/hour, 2/minute "
            "per IP. The onboarding (username) step requires a Cloudflare Turnstile "
            "token; without it the account is still created and email-verified but has "
            "no username."
        ),
    )
    ap.add_argument("--count", type=int, default=1, help="how many accounts to create (default 1)")
    ap.add_argument("--username", help="explicit username (only used when --onboard is set)")
    ap.add_argument("--password", help="password for all accounts (else random per account)")
    ap.add_argument("--timeout", type=int, default=180, help="max seconds to wait for the verification email")
    ap.add_argument("--onboard", action="store_true", help="attempt the username/onboarding step")
    ap.add_argument("--turnstile-token", help="Cloudflare Turnstile token for the onboarding API")
    ap.add_argument("--manual", action="store_true",
                    help="human-in-the-loop: create+verify account, poll until onboarding is done "
                         "(you click the Turnstile checkbox in a browser), then auto-create an API key")
    ap.add_argument("--api-key-name", default="marble-qa", help="name for the created API key (default marble-qa)")
    ap.add_argument("--refresh", help="exchange a Firebase refresh token for a fresh idToken (switch-login helper)")
    ap.add_argument("--out", default="accounts.jsonl", help="append credentials to this file (default accounts.jsonl)")
    ap.add_argument("--delay", type=float, default=3.0, help="seconds between accounts (default 3)")
    ap.add_argument("--proxy", help="single proxy URI for all traffic (http://user:pass@host:port or socks5://user:pass@host:port)")
    ap.add_argument("--proxy-pool", help="comma/newline-separated proxy URIs, one IP per account (rotates per account)")
    opts = ap.parse_args()

    if opts.refresh:
        print(json.dumps(refresh_id_token(opts.refresh), indent=2))
        return

    pool = load_proxy_pool(opts.proxy_pool)
    if opts.proxy and not pool:
        pool = [opts.proxy]
    if not pool and not opts.proxy:
        pool = [None]
    pool = [None if p == "DIRECT" else p for p in pool]
    opts.proxy_pool_list = pool
    if len(pool) > 1:
        print(f"[proxy] using pool of {len(pool)} IPs, rotating per mailbox/account", flush=True)
    elif pool[0]:
        print(f"[proxy] using {pool[0]}", flush=True)

    out = open(opts.out, "a", encoding="utf-8")
    ok = 0
    try:
        for i in range(opts.count):
            set_proxy(pool[i % len(pool)])
            print(f"[{i+1}/{opts.count}] registering...", flush=True)
            try:
                rec = register_one(i, opts)
            except BotError as e:
                print(f"  FAILED: {e}", flush=True)
                continue
            if opts.manual:
                print(
                    f"  next: open https://marble.worldlabs.ai/sign-in in a browser, log in as\n"
                    f"        {rec['email']} / {rec['password']}\n"
                    f"        complete onboarding and click the Turnstile checkbox.\n"
                    f"  waiting for onboarding to complete (polling user profile)...",
                    flush=True,
                )
                profile, fresh_token = wait_for_onboarding(
                    rec["uid"], rec["id_token"], rec["refresh_token"], timeout=opts.timeout
                )
                if profile:
                    rec["onboarded"] = True
                    rec["username"] = profile.get("username")
                    rec["id_token"] = fresh_token
                    print(f"  onboarding detected: username={rec['username']}", flush=True)
                    try:
                        rec["api_key"] = create_api_key(rec["uid"], rec["id_token"], opts.api_key_name)
                        print(f"  created API key: {rec['api_key']}", flush=True)
                    except BotError as e:
                        print(f"  API key creation failed: {e}", flush=True)
                else:
                    print("  timed out waiting for onboarding", flush=True)
            ok += 1
            rec["created_at"] = datetime.now(UTC).isoformat()
            out.write(json.dumps(rec) + "\n")
            out.flush()
            status = "email-verified" if rec["email_verified"] else "UNVERIFIED"
            if rec["onboarded"]:
                status += " + onboarded"
                if rec.get("api_key"):
                    status += " + api-key"
            elif rec["onboard_error"]:
                status += f" (onboarding failed: {rec['onboard_error']})"
            print(f"  ok  {rec['email']}  [{status}]", flush=True)
            if i < opts.count - 1 and opts.delay:
                time.sleep(opts.delay)
    finally:
        out.close()

    print(f"\ndone: {ok}/{opts.count} created. Credentials appended to {opts.out}")
    if ok:
        print("Sign in at https://marble.worldlabs.ai/sign-in with the printed email/password.")
        print("Switch login with: python marble_register.py --refresh <refresh_token>")


if __name__ == "__main__":
    sys.exit(main())
