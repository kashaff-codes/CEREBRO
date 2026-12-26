"""
Spending limits for the paid (Anthropic) part of the news checker.

One researched check costs about $0.10. The demo login is public and sign-up is
open, so a per-account limit alone can be sidestepped by making accounts: the
site-wide limit is the one that bounds the bill. Counts live in Postgres, because
the free host restarts often and an in-process counter would reset each time;
without a database they fall back to this process's memory.

This is the application's limit. Set one in the Anthropic console as well: it is
the only limit that still holds if this code is wrong.
"""

from __future__ import annotations

import logging
import time
from collections import deque
from datetime import datetime, timezone

from fastapi import HTTPException, status

from services.api.core.config import settings
from services.api.core.db import db

log = logging.getLogger("cerebro.budget")

DEEP_COST = 3  # "Dig deeper" searches more widely, so it counts as three checks

_memory: dict[tuple[str, str], int] = {}
_recent: dict[str, deque[float]] = {}


def check_rate(user_id: str) -> None:
    """At most RATE_LIMIT_PER_MINUTE news checks a minute per account, else 429."""
    now = time.monotonic()
    for key in [k for k, q in _recent.items() if not q or now - q[-1] >= 60]:
        del _recent[key]
    hits = _recent.setdefault(user_id, deque())
    while hits and now - hits[0] >= 60:
        hits.popleft()
    if len(hits) >= settings.rate_limit_per_minute:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many checks in a minute. Wait a moment and try again.",
            headers={"Retry-After": str(int(60 - (now - hits[0])) + 1)},
        )
    hits.append(now)


async def _take(scope: str, cost: int, limit: int) -> bool:
    """Atomically add `cost` to today's count for `scope` if it stays within `limit`."""
    if cost > limit:
        return False
    day = datetime.now(timezone.utc).date()
    if db.is_connected:
        try:
            rows = await db.fetch_unscoped(
                """
                INSERT INTO cerebro.usage_daily AS u (day, scope, used) VALUES ($1, $2, $3)
                ON CONFLICT (day, scope) DO UPDATE SET used = u.used + EXCLUDED.used
                WHERE u.used + EXCLUDED.used <= $4
                RETURNING used
                """,
                day, scope, cost, limit,
            )
            return bool(rows)
        except Exception as exc:  # noqa: BLE001 - still capped, per process
            log.warning("usage table unavailable (%s); counting in memory", exc)
    today = day.isoformat()
    for key in [k for k in _memory if k[0] != today]:
        del _memory[key]
    used = _memory.get((today, scope), 0)
    if used + cost > limit:
        return False
    _memory[(today, scope)] = used + cost
    return True


async def allow_paid_check(user_id: str, depth: str = "standard") -> bool:
    """Reserve one paid check from the account's and the site's daily allowance."""
    cost = DEEP_COST if depth == "deep" else 1
    if not await _take(f"user:{user_id}", cost, settings.news_daily_per_account):
        return False
    if not await _take("site", cost, settings.news_daily_total):
        log.warning("site-wide daily limit for paid news checks reached")
        return False
    return True
