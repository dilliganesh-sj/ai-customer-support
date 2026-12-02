"""Pure-Python computation for the dashboard.

Everything here runs server-side. It takes the rows the database returns
and produces the exact numbers and charts the templates render, so the
browser only ever receives finished values.

The logic maps 1:1 to what the old React dashboard computed in
``dashboard/src/AppLayout.tsx`` (DashboardHome), the tickets/events/
knowledge-base pages, and ``dashboard/src/lib/types.ts``.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_datetime(value) -> datetime:
    """Parse a DB timestamp (ISO string or datetime) into an aware datetime.

    Naive timestamps are treated as UTC, matching how the JS ``new Date()``
    behaved for ``created_at`` / ``updated_at`` strings.
    """
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


# ---------------------------------------------------------------------------
# Status colouring (shared by home breakdowns, status badges, and charts).
# ---------------------------------------------------------------------------

STATUS_COLORS: dict[str, str] = {
    "open": "#257de0",
    "processing": "#257de0",
    "answered": "#0aac23",
    "processed": "#0aac23",
    "pending": "#fbb315",
    "escalated": "#dc3c3d",
    "failed": "#dc3c3d",
    "skipped": "#94a3b8",
    "closed": "#94a3b8",
}

TICKET_STATUS_ORDER: tuple[tuple[str, str], ...] = (
    ("Open", "open"),
    ("Answered", "answered"),
    ("Escalated", "escalated"),
)

EVENT_STATUS_ORDER: tuple[tuple[str, str], ...] = (
    ("Processing", "processing"),
    ("Processed", "processed"),
    ("Skipped", "skipped"),
    ("Failed", "failed"),
)


def status_color(status: str) -> str:
    return STATUS_COLORS.get(status, "#94a3b8")


# ---------------------------------------------------------------------------
# Home dashboard metrics (mirrors AppLayout.DashboardHome).
# ---------------------------------------------------------------------------

def dashboard_metrics(tickets: list[dict], events: list[dict],
                      messages: dict[int, list[dict]], now: datetime | None = None):
    now = now or utcnow()
    one_day = timedelta(days=1)
    one_day_ms = int(one_day.total_seconds() * 1000)

    def ms(v) -> int:
        """Milliseconds since epoch, as ``Date.now() - Date.parse(...)`` did."""
        return int((_as_datetime(v) - datetime(1970, 1, 1, tzinfo=timezone.utc)).total_seconds() * 1000)

    total_tickets = len(tickets)

    customers = len({(t.get("customer_email") or "").strip() for t in tickets}
                     - {""})

    active_threads = sum(
        1
        for t in tickets
        if any(
            m.get("direction") == "in"
            and ms(now) - ms(m["created_at"]) <= one_day_ms
            for m in messages.get(t["id"], [])
        )
    )

    new_today = sum(1 for t in tickets if ms(now) - ms(t["created_at"]) <= one_day_ms)

    status_breakdown = [
        {"name": name, "value": sum(1 for t in tickets if t["status"] == key), "color": status_color(key)}
        for name, key in TICKET_STATUS_ORDER
    ]
    status_breakdown = [s for s in status_breakdown if s["value"] > 0]

    event_breakdown = [
        {"name": name, "value": sum(1 for e in events if e["status"] == key), "color": status_color(key)}
        for name, key in EVENT_STATUS_ORDER
    ]
    event_breakdown = [s for s in event_breakdown if s["value"] > 0]

    def updated_key(t):
        return _as_datetime(t["updated_at"])

    recent_tickets = sorted(tickets, key=updated_key, reverse=True)[:4]

    return {
        "total_tickets": total_tickets,
        "customers": customers,
        "active_threads": active_threads,
        "new_today": new_today,
        "status_breakdown": status_breakdown,
        "event_breakdown": event_breakdown,
        "recent_tickets": recent_tickets,
        "chart": ticket_volume_chart(tickets, now),
    }


# ---------------------------------------------------------------------------
# Ticket volume chart (7 day rolling), as the Recharts AreaChart rendered.
# ---------------------------------------------------------------------------

DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]


def ticket_volume_chart(tickets: list[dict], now: datetime | None = None) -> list[dict]:
    now = now or utcnow()
    one_day = timedelta(days=1)
    today_local = now.astimezone().date()
    start = datetime(today_local.year, today_local.month, today_local.day, tzinfo=now.astimezone().tzinfo)

    buckets: list[tuple[int, str, list[dict]]] = []
    for i in range(6, -1, -1):
        day_start = start - timedelta(days=i)
        buckets.append((day_start, DAY_NAMES[day_start.weekday()], []))

    for t in tickets:
        created = _as_datetime(t["created_at"]).astimezone()
        for day_start, _name, items in buckets:
            if day_start <= created < day_start + one_day:
                items.append(t)
                break

    return [
        {
            "name": name,
            "received": len(items),
            "answered": sum(1 for t in items if t["status"] == "answered"),
        }
        for _, name, items in buckets
    ]


# ---------------------------------------------------------------------------
# Server-rendered SVG area chart (stands in for the Recharts AreaChart).
# ---------------------------------------------------------------------------

CHART = {
    "light": {"blue": "#257de0", "green": "#0aac23", "grid": "#e7e7e7", "tick": "#666666"},
    "dark": {"blue": "#338ced", "green": "#0aac23", "grid": "#303030", "tick": "#9c9c9c"},
}

_CHART_W, _CHART_H = 600, 260
_LEFT, _RIGHT, _TOP, _BOTTOM = 40, 12, 14, 34


def render_area_chart(chart_data: list[dict], mode: str = "light") -> str:
    """Render the 7-day ticket volume as an SVG area chart.

    ``blue`` stops are 5%->0% and green 10%->0% opacity, matching the
    Recharts linearGradients (washTotal / washResolved) in AppLayout.tsx.
    """
    if not chart_data:
        return ""

    theme = CHART[mode if mode in CHART else "light"]
    blue, green, grid, tick = theme["blue"], theme["green"], theme["grid"], theme["tick"]

    values = [v for d in chart_data for v in (d["received"], d["answered"])]
    max_val = max(values) if values else 0
    if max_val == 0:
        max_val = 1

    inner_w = _CHART_W - _LEFT - _RIGHT
    inner_h = _CHART_H - _TOP - _BOTTOM
    n = len(chart_data)
    step = inner_w / max(n - 1, 1)

    def x(i: float) -> float:
        return _LEFT + i * step

    def y(v: float) -> float:
        return _TOP + inner_h * (1 - v / max_val)

    def series_path(get):
        pts = [f"{x(i)},{y(get(d)):.1f}" for i, d in enumerate(chart_data)]
        return " ".join(pts)

    received = series_path(lambda d: d["received"])
    answered = series_path(lambda d: d["answered"])

    def area_polygon(get):
        pts = [f"{x(i)},{y(get(d)):.1f}" for i, d in enumerate(chart_data)]
        return " ".join([*pts, f"{x(n - 1)},{y(0):.1f}", f"{x(0)},{y(0):.1f}"])

    # Horizontal gridlines at 0 / 1/4 ... 1
    grid_lines = []
    for i in range(5):
        gy = _TOP + inner_h * i / 4
        grid_lines.append(f'<line x1="{_LEFT}" y1="{gy}" x2="{_CHART_W - _RIGHT}" y2="{gy}" stroke="{grid}" stroke-width="1"/>')

    # Y axis labels (0 .. max, fraction labels)
    y_labels = []
    for i in range(5):
        gy = _TOP + inner_h * i / 4
        val = round(max_val * (1 - i / 4))
        y_labels.append(f'<text x="{_LEFT - 8}" y="{gy + 4}" text-anchor="end" font-size="12" fill="{tick}">{val}</text>')

    # X axis labels
    x_labels = []
    for i, d in enumerate(chart_data):
        cx = x(i)
        x_labels.append(f'<text x="{cx}" y="{_CHART_H - 8}" text-anchor="middle" font-size="12" fill="{tick}">{d["name"]}</text>')

    return f'''<svg viewBox="0 0 {_CHART_W} {_CHART_H}" class="w-full" role="img" aria-label="Ticket volume over the last 7 days" preserveAspectRatio="xMidYMid meet">
  <defs>
    <linearGradient id="washTotal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="5%" stop-color="{blue}" stop-opacity="0.14"/>
      <stop offset="95%" stop-color="{blue}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="washAnswered" x1="0" y1="0" x2="0" y2="1">
      <stop offset="5%" stop-color="{green}" stop-opacity="0.10"/>
      <stop offset="95%" stop-color="{green}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  {''.join(grid_lines)}
  {''.join(y_labels)}
  {''.join(x_labels)}
  <polygon points="{area_polygon(lambda d: d['received'])}" fill="url(#washTotal)"/>
  <polygon points="{area_polygon(lambda d: d['answered'])}" fill="url(#washAnswered)"/>
  <polyline points="{received}" fill="none" stroke="{blue}" stroke-width="2"/>
  <polyline points="{answered}" fill="none" stroke="{green}" stroke-width="2"/>
</svg>'''