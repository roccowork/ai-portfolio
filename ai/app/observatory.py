"""Web3 Public RPC & AI API Real-Time Observatory.

Periodically probes public Web3 JSON-RPC endpoints (EVM eth_blockNumber,
Solana getSlot) and major AI/Cloud infrastructure APIs using lightweight
async HTTP requests (zero LLM cost, zero external API fees).

Key engineering features:
- Detects "silent-stale" Web3 RPC nodes via per-chain block height Sync Lag
- Tracks rolling 24-sample history per endpoint for uptime %, avg, and P95 latency
- Zero private infrastructure exposure (only displays configurable region label)
"""

import asyncio
import logging
import math
import os
import time
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx

log = logging.getLogger("ai.observatory")

HISTORY_SIZE = 24
DEFAULT_INTERVAL = 120.0
REFRESH_COOLDOWN = 30.0
PROBE_TIMEOUT = 6.0


@dataclass(frozen=True)
class Target:
    id: str
    group: str  # "web3" | "ai"
    name: str
    url: str
    chain: str = ""  # Web3 chain name
    kind: str = "http"  # "evm" | "solana" | "http"
    lag_warn: int = 5  # Block/slot lag threshold for degraded status
    slow_ms: int = 1500


DEFAULT_TARGETS: tuple[Target, ...] = (
    # Web3 Public RPC endpoints (real JSON-RPC block/slot queries)
    Target("eth-publicnode", "web3", "PublicNode", "https://ethereum-rpc.publicnode.com", "Ethereum", "evm", 4, 1500),
    Target("eth-drpc", "web3", "dRPC", "https://eth.drpc.org", "Ethereum", "evm", 4, 1500),
    Target("eth-1rpc", "web3", "1RPC", "https://1rpc.io/eth", "Ethereum", "evm", 4, 1500),
    Target("eth-mevblocker", "web3", "MEV Blocker", "https://rpc.mevblocker.io", "Ethereum", "evm", 4, 1500),
    Target("arb-official", "web3", "Arbitrum Official", "https://arb1.arbitrum.io/rpc", "Arbitrum", "evm", 20, 1500),
    Target("arb-publicnode", "web3", "PublicNode", "https://arbitrum-one-rpc.publicnode.com", "Arbitrum", "evm", 20, 1500),
    Target("base-official", "web3", "Base Official", "https://mainnet.base.org", "Base", "evm", 10, 1500),
    Target("base-publicnode", "web3", "PublicNode", "https://base-rpc.publicnode.com", "Base", "evm", 10, 1500),
    Target("op-official", "web3", "Optimism Official", "https://mainnet.optimism.io", "Optimism", "evm", 10, 1500),
    Target("op-publicnode", "web3", "PublicNode", "https://optimism-rpc.publicnode.com", "Optimism", "evm", 10, 1500),
    Target("sol-official", "web3", "Solana Mainnet", "https://api.mainnet-beta.solana.com", "Solana", "solana", 40, 2000),
    Target("sol-publicnode", "web3", "PublicNode", "https://solana-rpc.publicnode.com", "Solana", "solana", 40, 2000),
    # AI APIs & Cloud Infrastructure endpoints
    Target("ai-openai", "ai", "OpenAI API", "https://api.openai.com/v1/models", "AI API", "http", slow_ms=1500),
    Target("ai-anthropic", "ai", "Anthropic API", "https://api.anthropic.com/v1/messages", "AI API", "http", slow_ms=1500),
    Target("ai-gemini", "ai", "Google Gemini API", "https://generativelanguage.googleapis.com/", "AI API", "http", slow_ms=1500),
    Target("ai-openrouter", "ai", "OpenRouter API", "https://openrouter.ai/api/v1/models", "AI API", "http", slow_ms=1500),
    Target("infra-github", "ai", "GitHub API", "https://api.github.com/zen", "Dev & Cloud", "http", slow_ms=1200),
    Target("infra-ghcr", "ai", "GHCR Registry", "https://ghcr.io/v2/", "Dev & Cloud", "http", slow_ms=1200),
    Target("infra-cloudflare", "ai", "Cloudflare Edge", "https://1.1.1.1/cdn-cgi/trace", "Dev & Cloud", "http", slow_ms=1000),
    Target("infra-terraform", "ai", "Terraform Registry", "https://registry.terraform.io/.well-known/terraform.json", "Dev & Cloud", "http", slow_ms=1200),
)


def percentile(values: list[int], p: float) -> int | None:
    if not values:
        return None
    s = sorted(values)
    idx = max(0, min(len(s) - 1, math.ceil(len(s) * p) - 1))
    return s[idx]


def _parse_block(kind: str, payload: dict) -> int | None:
    if "error" in payload and payload["error"]:
        return None
    res = payload.get("result")
    if kind == "evm" and isinstance(res, str) and res.startswith("0x"):
        try:
            return int(res, 16)
        except ValueError:
            return None
    if kind == "solana" and isinstance(res, int) and res >= 0:
        return res
    return None


class Observatory:
    def __init__(
        self,
        targets: tuple[Target, ...] = DEFAULT_TARGETS,
        transport: httpx.AsyncBaseTransport | None = None,
        region: str | None = None,
        interval: float = DEFAULT_INTERVAL,
        cooldown: float = REFRESH_COOLDOWN,
        timeout: float = PROBE_TIMEOUT,
    ):
        self.targets = targets
        self.region = region or os.environ.get("OBSERVATORY_REGION", "Asia-Pacific (HK)")
        self.interval = interval
        self.cooldown = cooldown
        self.timeout = timeout
        self._client = httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            transport=transport,
            headers={"User-Agent": "ops-desk-observatory/1.0"},
        )
        self._history: dict[str, deque[dict]] = {t.id: deque(maxlen=HISTORY_SIZE) for t in targets}
        self._latest: dict | None = None
        self._last_mono = 0.0
        self._lock = asyncio.Lock()

    async def close(self) -> None:
        await self._client.aclose()

    async def _probe_one(self, t: Target) -> dict:
        t0 = time.perf_counter()
        try:
            if t.kind == "evm":
                r = await self._client.post(
                    t.url,
                    json={"jsonrpc": "2.0", "id": 1, "method": "eth_blockNumber", "params": []},
                )
            elif t.kind == "solana":
                r = await self._client.post(
                    t.url,
                    json={"jsonrpc": "2.0", "id": 1, "method": "getSlot", "params": []},
                )
            else:
                r = await self._client.get(t.url)
            ms = max(1, round((time.perf_counter() - t0) * 1000))
        except httpx.TimeoutException:
            return {"target": t, "ok": False, "status": "down", "ms": None, "code": None, "block": None, "reason": "timeout"}
        except httpx.HTTPError as e:
            return {
                "target": t,
                "ok": False,
                "status": "down",
                "ms": None,
                "code": None,
                "block": None,
                "reason": type(e).__name__,
            }

        if t.kind in ("evm", "solana"):
            if r.status_code != 200:
                return {"target": t, "ok": False, "status": "down", "ms": ms, "code": r.status_code, "block": None, "reason": f"HTTP {r.status_code}"}
            try:
                block = _parse_block(t.kind, r.json())
            except ValueError:
                block = None
            if block is None:
                return {"target": t, "ok": False, "status": "down", "ms": ms, "code": r.status_code, "block": None, "reason": "invalid rpc response"}
            status = "degraded" if ms >= t.slow_ms else "ok"
            reason = f"slow ({ms}ms)" if status == "degraded" else ""
            return {"target": t, "ok": True, "status": status, "ms": ms, "code": r.status_code, "block": block, "reason": reason}

        # Standard HTTP/API endpoint: < 500 proves TCP + TLS + API gateway reachability
        if r.status_code >= 500:
            return {"target": t, "ok": False, "status": "down", "ms": ms, "code": r.status_code, "block": None, "reason": f"HTTP {r.status_code}"}
        status = "degraded" if ms >= t.slow_ms else "ok"
        reason = f"slow ({ms}ms)" if status == "degraded" else ""
        return {"target": t, "ok": True, "status": status, "ms": ms, "code": r.status_code, "block": None, "reason": reason}

    async def probe_all(self) -> dict:
        async with self._lock:
            raw = await asyncio.gather(*(self._probe_one(t) for t in self.targets))
            now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")

            # Compute max observed block height per Web3 chain to detect stale RPCs
            chain_max: dict[str, int] = {}
            for item in raw:
                t = item["target"]
                if t.group == "web3" and item["block"] is not None:
                    chain_max[t.chain] = max(chain_max.get(t.chain, 0), item["block"])

            items: list[dict] = []
            for item in raw:
                t: Target = item["target"]
                lag: int | None = None
                status = item["status"]
                reason = item["reason"]
                if t.group == "web3" and item["block"] is not None and t.chain in chain_max:
                    lag = chain_max[t.chain] - item["block"]
                    if lag >= t.lag_warn:
                        status = "degraded"
                        unit = "slots" if t.kind == "solana" else "blocks"
                        reason = f"lag -{lag} {unit}"

                sample = {"ts": now_iso, "status": status, "ms": item["ms"]}
                hist = self._history[t.id]
                hist.append(sample)

                ok_count = sum(1 for h in hist if h["status"] != "down")
                uptime_pct = round(ok_count / len(hist) * 100, 1) if hist else 0.0
                latencies = [h["ms"] for h in hist if isinstance(h["ms"], int)]
                avg_ms = round(sum(latencies) / len(latencies)) if latencies else None
                p95_ms = percentile(latencies, 0.95)

                items.append(
                    {
                        "id": t.id,
                        "group": t.group,
                        "chain": t.chain,
                        "name": t.name,
                        "url": t.url,
                        "kind": t.kind,
                        "status": status,
                        "ms": item["ms"],
                        "code": item["code"],
                        "block": item["block"],
                        "lag": lag,
                        "reason": reason,
                        "uptime_pct": uptime_pct,
                        "avg_ms": avg_ms,
                        "p95_ms": p95_ms,
                        "samples": len(hist),
                        "history": list(hist),
                    }
                )

            web3 = [x for x in items if x["group"] == "web3"]
            ai_items = [x for x in items if x["group"] == "ai"]
            ok_total = sum(1 for x in items if x["status"] == "ok")
            degraded_total = sum(1 for x in items if x["status"] == "degraded")
            down_total = sum(1 for x in items if x["status"] == "down")
            fastest_rpc = min((x for x in web3 if x["status"] == "ok" and x["ms"] is not None), key=lambda x: x["ms"], default=None)

            self._latest = {
                "ts": now_iso,
                "region": self.region,
                "interval_sec": int(self.interval),
                "summary": {
                    "total": len(items),
                    "ok": ok_total,
                    "degraded": degraded_total,
                    "down": down_total,
                    "healthy_pct": round((ok_total + degraded_total) / len(items) * 100, 1) if items else 0.0,
                    "chains": len(chain_max),
                    "fastest_rpc": {
                        "chain": fastest_rpc["chain"],
                        "name": fastest_rpc["name"],
                        "ms": fastest_rpc["ms"],
                    }
                    if fastest_rpc
                    else None,
                },
                "chain_heads": chain_max,
                "web3": web3,
                "ai": ai_items,
            }
            self._last_mono = time.monotonic()
            return self._latest

    async def snapshot(self) -> dict:
        if self._latest is None:
            return await self.probe_all()
        return self._latest

    async def refresh(self) -> tuple[dict, bool]:
        """Manual refresh with global cooldown to prevent probe abuse."""
        if self._latest is not None and time.monotonic() - self._last_mono < self.cooldown:
            return self._latest, False
        return await self.probe_all(), True

    async def run_loop(self) -> None:
        await asyncio.sleep(2.0)
        while True:
            try:
                await self.probe_all()
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.warning("Observatory probe failed: %s", e)
            await asyncio.sleep(self.interval)
