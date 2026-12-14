"""Unit tests for Web3 RPC + AI API Real-Time Observatory."""

import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.observatory import Observatory, Target, percentile


def _mock_transport(handlers: dict[str, tuple[int, dict | str] | Exception]) -> httpx.MockTransport:
    def handle(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        res = handlers.get(url)
        if isinstance(res, Exception):
            raise res
        if res is None:
            return httpx.Response(404)
        code, body = res
        if isinstance(body, dict):
            return httpx.Response(code, json=body)
        return httpx.Response(code, text=body)

    return httpx.MockTransport(handle)


def test_percentile():
    assert percentile([], 0.95) is None
    assert percentile([10, 20, 30, 40, 50], 0.95) == 50
    assert percentile([10, 20, 30, 40, 50], 0.5) == 30


def test_web3_sync_lag_and_ai_reachability():
    targets = (
        Target("eth-a", "web3", "FastNode", "https://rpc-a.test", "Ethereum", "evm", lag_warn=4, slow_ms=5000),
        Target("eth-b", "web3", "StaleNode", "https://rpc-b.test", "Ethereum", "evm", lag_warn=4, slow_ms=5000),
        Target("sol-a", "web3", "SolOK", "https://sol-a.test", "Solana", "solana", lag_warn=40, slow_ms=5000),
        Target("sol-b", "web3", "SolDown", "https://sol-b.test", "Solana", "solana", lag_warn=40, slow_ms=5000),
        Target("ai-a", "ai", "OpenAI", "https://openai.test", "AI API", "http", slow_ms=5000),
        Target("ai-b", "ai", "BrokenAPI", "https://broken.test", "AI API", "http", slow_ms=5000),
    )
    transport = _mock_transport(
        {
            "https://rpc-a.test": (200, {"jsonrpc": "2.0", "id": 1, "result": hex(21_000_010)}),
            "https://rpc-b.test": (200, {"jsonrpc": "2.0", "id": 1, "result": hex(21_000_000)}),
            "https://sol-a.test": (200, {"jsonrpc": "2.0", "id": 1, "result": 300_000_100}),
            "https://sol-b.test": httpx.ReadTimeout("timed out"),
            # 401 on protected AI endpoint still proves gateway reachability
            "https://openai.test": (401, {"error": "unauthorized"}),
            "https://broken.test": (502, "bad gateway"),
        }
    )

    obs = Observatory(targets=targets, transport=transport, region="Test-Region", cooldown=60.0)
    data = asyncio.run(obs.probe_all())
    asyncio.run(obs.close())

    by_id = {x["id"]: x for x in data["web3"] + data["ai"]}
    assert data["region"] == "Test-Region"
    assert data["chain_heads"]["Ethereum"] == 21_000_010
    assert by_id["eth-a"]["status"] == "ok"
    assert by_id["eth-a"]["lag"] == 0
    # Stale RPC node is 10 blocks behind -> flagged as degraded
    assert by_id["eth-b"]["status"] == "degraded"
    assert by_id["eth-b"]["lag"] == 10
    assert "lag -10 blocks" in by_id["eth-b"]["reason"]
    assert by_id["sol-a"]["status"] == "ok"
    assert by_id["sol-a"]["block"] == 300_000_100
    assert by_id["sol-b"]["status"] == "down"
    assert by_id["sol-b"]["reason"] == "timeout"
    assert by_id["ai-a"]["status"] == "ok"
    assert by_id["ai-a"]["code"] == 401
    assert by_id["ai-b"]["status"] == "down"
    assert by_id["ai-b"]["code"] == 502
    assert data["summary"]["total"] == 6
    assert data["summary"]["down"] == 2
    assert data["summary"]["degraded"] == 1


def test_observatory_cooldown_and_api_routes(tmp_path):
    calls = 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if "rpc" in str(request.url):
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": hex(100 + calls)})
        return httpx.Response(200, text="ok")

    targets = (
        Target("eth-a", "web3", "NodeA", "https://rpc.test", "Ethereum", "evm", lag_warn=4, slow_ms=5000),
        Target("ai-a", "ai", "GitHub", "https://gh.test", "Dev & Cloud", "http", slow_ms=5000),
    )
    obs = Observatory(targets=targets, transport=httpx.MockTransport(handle), cooldown=60.0)
    app = create_app(Settings(data_dir=tmp_path, api_key=""), observatory=obs)
    client = TestClient(app)

    r1 = client.get("/api/ai/observatory")
    assert r1.status_code == 200
    body1 = r1.json()
    assert len(body1["web3"]) == 1
    assert len(body1["ai"]) == 1
    assert body1["web3"][0]["samples"] == 1

    # Manual refresh inside cooldown returns cached snapshot without re-probing
    r2 = client.post("/api/ai/observatory/refresh")
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["refreshed"] is False
    assert calls == 2
    assert json.loads(r2.text)["web3"][0]["samples"] == 1
