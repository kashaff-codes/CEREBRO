"""Spending limits on paid news checks, and the tenant filter on the corpus query."""
from __future__ import annotations

import asyncio
import os
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-0123456789")
pytest.importorskip("fastapi")
pytest.importorskip("asyncpg")
from fastapi import HTTPException  # noqa: E402

from services.api.core import budget  # noqa: E402
from services.api.core.config import settings  # noqa: E402
from services.api.core.db import Database  # noqa: E402
from services.api.routers import news  # noqa: E402


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(budget, "db", SimpleNamespace(is_connected=False))
    monkeypatch.setattr(budget, "_memory", {})
    monkeypatch.setattr(budget, "_recent", {})
    monkeypatch.setattr(settings, "news_daily_per_account", 3)
    monkeypatch.setattr(settings, "news_daily_total", 5)


def allow(user, depth="standard"):
    return asyncio.run(budget.allow_paid_check(user, depth))


def test_account_limit():
    assert [allow("a") for _ in range(4)] == [True, True, True, False]
    assert allow("b")


def test_making_more_accounts_does_not_raise_the_site_limit():
    assert sum(allow(f"user-{i}") for i in range(20)) == 5


def test_deep_checks_cost_more():
    assert allow("a", "deep")
    assert not allow("a")


def test_zero_turns_paid_checks_off(monkeypatch):
    monkeypatch.setattr(settings, "news_daily_total", 0)
    assert not allow("a")


def test_requests_per_minute(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_per_minute", 2)
    budget.check_rate("a")
    budget.check_rate("a")
    with pytest.raises(HTTPException) as e:
        budget.check_rate("a")
    assert e.value.status_code == 429
    budget.check_rate("b")


def test_over_the_limit_no_paid_provider_is_called():
    paid, free = SimpleNamespace(name="anthropic"), SimpleNamespace(name="template")
    chain = SimpleNamespace(providers=[paid, free])
    assert news._uses_paid(chain)
    assert [p.name for p in news._free_chain(chain).providers] == ["template"]


def test_corpus_query_filters_by_tenant(monkeypatch):
    seen = {}

    async def fetch(tenant_id, sql, *args):
        seen.update(tenant=tenant_id, sql=sql, args=args)
        return []

    monkeypatch.setattr(news, "db", SimpleNamespace(is_connected=True, fetch=fetch))
    asyncio.run(news._load_corpus("tenant-a"))
    assert "d.tenant_id = $1" in seen["sql"] and seen["args"] == ("tenant-a",)


@pytest.mark.skipif("DATABASE_URL" not in os.environ, reason="needs PostgreSQL (runs in CI)")
def test_against_postgres(monkeypatch):
    """The CI role is a superuser, so RLS is bypassed: only the query's filter isolates."""

    async def run():
        d = Database(os.environ["DATABASE_URL"])
        await d.connect()
        tenants = []
        try:
            for name in ("a", "b"):
                slug = f"iso-{name}-{uuid.uuid4()}"
                row = await d.fetch_unscoped(
                    "INSERT INTO cerebro.tenants (name, slug) VALUES ($1, $1) RETURNING id", slug)
                tenants.append(str(row[0]["id"]))
                await d.execute(
                    tenants[-1],
                    "INSERT INTO cerebro.documents (tenant_id, kind, body) VALUES ($1::uuid, 'evidence', $2)",
                    tenants[-1], f"private to {name}")
            monkeypatch.setattr(news, "db", d)
            monkeypatch.setattr(budget, "db", d)
            texts = [c.text for c in await news._load_corpus(tenants[0])]
            user = str(uuid.uuid4())
            scope = f"test:{user}"
            taken = await asyncio.gather(*(budget._take(scope, 1, 3) for _ in range(8)))
            await d.fetch_unscoped("DELETE FROM cerebro.usage_daily WHERE scope = $1", scope)
            return texts, sum(taken)
        finally:
            for t in tenants:
                await d.fetch_unscoped("DELETE FROM cerebro.tenants WHERE id = $1::uuid", t)
            await d.close()

    texts, taken = asyncio.run(run())
    assert texts == ["private to a"]
    assert taken == 3
