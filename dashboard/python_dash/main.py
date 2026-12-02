"""Python dashboard routes: Jinja2 pages served by FastAPI.

When the ``python_dash`` package exists next to the React build, FastAPI
mounts these routes under ``/dash`` (with the React build still served at
root for anything that still links there). See the hook at the bottom of
``app/main.py``.

Login uses a small signed cookie scoped to the dashboard, so the existing
``/api/*`` routes keep using HTTP Basic untouched.
"""

from __future__ import annotations

import hmac
import secrets
from datetime import timedelta
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Form, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from app.config import settings
from app import db

from . import engine

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates"
templates = Jinja2Templates(directory=str(TEMPLATE_DIR))

# Full date formatting mirrors ``toLocaleString()`` from types.ts.
templates.env.filters.setdefault(
    "tolocale",
    lambda dt: engine._as_datetime(dt).strftime("%m/%d/%Y, %I:%M:%S %p"),
)
templates.env.filters.setdefault("status_color", engine.status_color)
templates.env.filters.setdefault("render_area_chart", engine.render_area_chart)


def theme_mode(request: Request) -> str:
    return "dark" if request.cookies.get("dash-theme") == "dark" else "light"


SESSION_COOKIE = "dash_session"
SESSION_DAYS = 7
SESSION_HASH_SECRET = settings.dashboard_password or "insecure-dev-secret"

def _sign(payload: str) -> str:
    return hmac.new(SESSION_HASH_SECRET.encode(), payload.encode(), "sha256").hexdigest()


def _make_session_value(username: str) -> str:
    payload = f"{username}:{secrets.token_urlsafe(24)}"
    return f"{payload}.{_sign(payload)}"


def _verify_session(value: str | None) -> bool:
    if not value or "." not in value:
        return False
    payload, sig = value.rsplit(".", 1)
    return hmac.compare_digest(_sign(payload), sig)


def require_login(request: Request) -> None:
    cookie = request.cookies.get(SESSION_COOKIE)
    if _verify_session(cookie):
        return
    wants_html = request.headers.get("accept", "").startswith("text/html")
    if wants_html:
        raise HTTPException(status_code=303, headers={"Location": "/dash/login"})
    raise HTTPException(status_code=401, detail="Not logged in")


# Anything that must work before login (login form, logout, static assets)
# lives on `public`. The data pages live on `router`, which requires login.
router = APIRouter(prefix="/dash", dependencies=[Depends(require_login)])
public = APIRouter(prefix="/dash")

# Static assets (app.css / app.js) are served at /dash/static by app.main.py.
# We only register the URL helper here; FastAPI does not apply an APIRouter
# prefix to Mount routes, so mounting inside this router is unreliable.
templates.env.globals["static_url"] = lambda path: f"/dash/static{path}"


@public.get("/login")
def login_page(request: Request):
    if _verify_session(request.cookies.get(SESSION_COOKIE)):
        return RedirectResponse("/dash/", status_code=302)
    return templates.TemplateResponse(request, "login.html", {"error": None})


@public.post("/login")
def login_submit(request: Request, username: str = Form(""), password: str = Form("")):
    valid = (
        settings.dashboard_password != ""
        and secrets.compare_digest(username.encode(), settings.dashboard_username.encode())
        and secrets.compare_digest(password.encode(), settings.dashboard_password.encode())
    )
    if not valid:
        return templates.TemplateResponse(
            request, "login.html", {"error": "Wrong username or password"}, status_code=401
        )

    response = RedirectResponse("/dash/", status_code=302)
    response.set_cookie(
        SESSION_COOKIE,
        _make_session_value(username),
        max_age=int(timedelta(days=SESSION_DAYS).total_seconds()),
        httponly=True,
        samesite="lax",
        path="/dash/",
    )
    return response


@public.post("/logout")
def logout(request: Request):
    response = RedirectResponse("/dash/login", status_code=302)
    response.delete_cookie(SESSION_COOKIE, path="/dash/")
    return response


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

@router.get("/", response_class=HTMLResponse)
def home(request: Request):
    tickets = db.list_tickets()
    events = db.list_events()
    messages = {
        t["id"]: db.list_messages(t["id"])
        for t in tickets
    }
    metrics = engine.dashboard_metrics(tickets, events, messages)
    return templates.TemplateResponse(
        request,
        "home.html",
        {
            "metrics": metrics,
            "page": "home",
            "theme_mode": theme_mode(request),
        },
    )


@router.get("/tickets", response_class=HTMLResponse)
def tickets(request: Request, selected: int | None = None):
    ticket_list = db.list_tickets()
    selected_ticket = None
    messages: list[dict] = []
    if selected is not None:
        selected_ticket = next((t for t in ticket_list if t["id"] == selected), None)
        if selected_ticket:
            messages = db.list_messages(selected)
    return templates.TemplateResponse(
        request,
        "tickets.html",
        {
            "page": "tickets",
            "tickets": ticket_list,
            "selected": selected_ticket,
            "messages": messages,
        },
    )


@router.get("/knowledge-base", response_class=HTMLResponse)
def knowledge_base(request: Request, entry: int | None = None):
    entries = db.list_knowledge_base()
    sections: list[dict] = []
    for row in entries:
        if not sections or sections[-1]["name"] != row["section"]:
            sections.append({"name": row["section"], "entries": []})
        sections[-1]["entries"].append(row)
    selected = next((e for e in entries if e["id"] == entry), None)
    return templates.TemplateResponse(
        request,
        "knowledge_base.html",
        {"page": "knowledge-base", "sections": sections, "entries": entries, "selected": selected},
    )


@router.get("/events", response_class=HTMLResponse)
def events(request: Request):
    return templates.TemplateResponse(
        request,
        "events.html",
        {"page": "events", "events": db.list_events()},
    )


# ---------------------------------------------------------------------------
# Small JSON + form endpoints backing the page interactions
# ---------------------------------------------------------------------------

@router.post("/poll")
def poll():
    from app.poller import poll_once

    poll_once()
    return JSONResponse({"ok": True})


@router.get("/tickets/{ticket_id}/messages")
def ticket_messages(ticket_id: int):
    return JSONResponse(db.list_messages(ticket_id))


@router.put("/knowledge-base/{entry_id}")
def update_entry(entry_id: int, payload: dict[str, Any]):
    from pydantic import BaseModel

    class Update(BaseModel):
        title: str
        content: str

    entry = db.update_knowledge_base_entry(entry_id, Update(**payload).title, Update(**payload).content)
    if entry is None:
        raise HTTPException(status_code=404, detail="Entry not found")
    return JSONResponse(entry)


@router.get("/search")
def search(q: str = ""):
    query = q.strip().lower()
    if not query:
        return JSONResponse({"results": []})
    tickets = db.list_tickets()
    entries = db.list_knowledge_base()
    results: list[dict] = []

    for t in tickets:
        haystacks = (t["subject"], t["customer_email"], t.get("category") or "")
        if any(query in str(h).lower() for h in haystacks):
            results.append(
                {
                    "id": f"ticket-{t['id']}",
                    "type": "ticket",
                    "target": "tickets",
                    "title": t["subject"],
                    "subtitle": f"{t['customer_email']} • {t.get('category') or 'General'}",
                    "status": t["status"],
                }
            )
    for e in entries:
        haystacks = (e["title"], e["content"], e["section"])
        if any(query in str(h).lower() for h in haystacks):
            results.append(
                {
                    "id": f"entry-{e['id']}",
                    "type": "entry",
                    "target": "knowledge-base",
                    "title": e["title"],
                    "subtitle": e["section"],
                }
            )
    return JSONResponse({"results": results[:8]})