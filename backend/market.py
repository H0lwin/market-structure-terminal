import asyncio
import time
from collections import OrderedDict, deque
from dataclasses import dataclass
from decimal import Decimal
from math import isfinite
from typing import Literal

import httpx
from fastapi import HTTPException

Timeframe = Literal["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"]
SECONDS = dict(zip(("1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"),
                   (60, 300, 900, 1800, 3600, 14400, 86400, 604800)))
HISTORY = 3000 + 100


@dataclass(frozen=True)
class Candle:
    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float


@dataclass(frozen=True)
class Contract:
    symbol: str
    exchange_symbol: str
    tick: float
    digits: int


@dataclass(frozen=True)
class CandleSeries:
    candles: list[Candle]
    requested_at: float


class Toobit:
    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        self.cache = OrderedDict()
        self.locks = [asyncio.Lock() for _ in range(64)]
        self.requests = asyncio.Semaphore(8)
        self.logs = deque(maxlen=100)
        self.last_update = None
        self.latency = None
        self.error = None
        self.offset = 0.0
        self.log_id = 0

    def now(self):
        return time.time() + self.offset

    async def request(self, path, **params):
        async with self.requests:
            start = time.monotonic()
            try:
                response = await self.client.get(path, params=params)
                response.raise_for_status()
                data = response.json()
                if isinstance(data, dict) and "code" in data and data["code"] not in (0, 200):
                    raise ValueError(f"API code {data['code']}")
            except (httpx.HTTPError, ValueError) as exc:
                self.error = f"Toobit request failed ({path})"
                self.log_id += 1
                self.logs.appendleft({"id": str(self.log_id), "at": int(time.time()), "level": "error", "source": "Toobit",
                                      "message": f"{self.error}: {type(exc).__name__}"})
                raise HTTPException(502, self.error) from exc
            self.latency = round((time.monotonic() - start) * 1000)
            self.last_update = int(time.time())
            self.error = None
            return data

    async def cached(self, key, ttl, load):
        async with self.locks[hash(key) % len(self.locks)]:
            cached = self.cache.get(key)
            if cached and time.monotonic() - cached[0] < ttl:
                self.cache.move_to_end(key)
                return cached[1]
            value = await load(cached[1] if cached else None)
            self.cache[key] = (time.monotonic(), value)
            self.cache.move_to_end(key)
            if len(self.cache) > 130:
                self.cache.popitem(last=False)
            return value

    async def contracts(self):
        async def load(_):
            data = await self.request("/api/v1/exchangeInfo")
            contracts = {}
            for row in data.get("contracts", []):
                exchange_symbol = row["symbol"]
                if (row.get("status") != "TRADING" or row.get("marginToken") != "USDT"
                        or not exchange_symbol.endswith("-SWAP-USDT")):
                    continue
                price_filter = next((f for f in row["filters"] if f["filterType"] == "PRICE_FILTER"), None)
                if not price_filter:
                    continue
                tick = Decimal(price_filter["tickSize"]).normalize()
                if tick <= 0:
                    continue
                symbol = exchange_symbol.removesuffix("-SWAP-USDT") + "USDT"
                contracts[symbol] = Contract(symbol, exchange_symbol, float(tick),
                                             max(0, -tick.as_tuple().exponent))
            if not contracts:
                raise HTTPException(502, "Toobit returned no active USDT-M contracts")
            self.offset = int(data["serverTime"]) / 1000 - time.time() + self.latency / 2000
            return contracts
        return await self.cached(("contracts",), 600, load)

    async def contract(self, symbol):
        contracts = await self.contracts()
        contract = contracts.get(symbol.upper().replace("-SWAP-", ""))
        if contract is None:
            raise HTTPException(404, "This symbol has no active Toobit USDT-M contract")
        return contract

    async def tickers(self):
        contracts = await self.contracts()
        by_exchange = {c.exchange_symbol: c for c in contracts.values()}

        async def load(_):
            data = await self.request("/quote/v1/contract/ticker/24hr")
            tickers = []
            for row in data:
                contract = by_exchange.get(row["s"])
                if not contract:
                    continue
                try:
                    price, opening, high, low, volume = (float(row[k]) for k in ("c", "o", "h", "l", "qv"))
                    updated_at = int(row["t"]) // 1000
                except (KeyError, TypeError, ValueError):
                    continue
                if not all(map(isfinite, (price, opening, high, low, volume))) or min(price, opening, low) <= 0:
                    continue
                change = (price / opening - 1) * 100
                tickers.append({
                    "symbol": contract.symbol, "exchangeSymbol": contract.exchange_symbol,
                    "digits": contract.digits, "tickSize": contract.tick,
                    "price": price, "changePct": change, "high24h": high, "low24h": low,
                    "volume": volume, "rangePct": (high - low) / opening * 100,
                    "trend": "bullish" if change > 0 else "bearish" if change < 0 else "neutral",
                    "updatedAt": updated_at,
                })
            if not tickers:
                raise HTTPException(502, "Toobit returned no USDT-M tickers")
            return sorted(tickers, key=lambda t: t["volume"], reverse=True)
        return await self.cached(("tickers",), 15, load)

    async def page(self, contract, tf, limit, end=None):
        params = {"symbol": contract.exchange_symbol, "interval": tf, "limit": limit}
        if end is not None:
            params["endTime"] = end
        rows = await self.request("/quote/v1/klines", **params)
        try:
            candles = {}
            for row in rows:
                timestamp = int(row[0])
                if end is not None and timestamp > end:
                    continue
                values = list(map(float, row[1:6]))
                o, h, low, close, volume = values
                if (not all(map(isfinite, values)) or not 0 < low <= min(o, close)
                        or h < max(o, close) or volume < 0):
                    raise ValueError("invalid OHLCV values")
                candles[timestamp // 1000] = Candle(timestamp // 1000, *values)
            return sorted(candles.values(), key=lambda c: c.time)
        except (TypeError, ValueError, IndexError, KeyError) as exc:
            raise HTTPException(502, "Toobit returned malformed candles") from exc

    async def history(self, contract, tf, count, end=None):
        result = []
        while count > 0:
            chunk = await self.page(contract, tf, min(1000, count), end)
            if not chunk:
                break
            result[:0] = chunk
            end = chunk[0].time * 1000 - 1
            count -= len(chunk)
        return result

    async def candles(self, contract, tf, count=HISTORY):
        async def load(previous):
            requested_at = self.now()
            if previous is None or not previous.candles:
                return CandleSeries(await self.history(contract, tf, count), requested_at)
            elapsed = max(0, int(requested_at) - previous.candles[-1].time)
            if elapsed >= SECONDS[tf] * 1000:
                return CandleSeries(await self.history(contract, tf, count), requested_at)
            recent = await self.page(contract, tf, min(1000, elapsed // SECONDS[tf] + 3))
            if not recent:
                raise HTTPException(502, "Toobit returned no recent candles")
            updated = {c.time: c for c in previous.candles}
            updated.update((c.time, c) for c in recent)
            return CandleSeries(sorted(updated.values(), key=lambda c: c.time)[-count:], requested_at)
        series = await self.cached(("candles", contract.symbol, tf, count), 5, load)
        if not series.candles:
            raise HTTPException(404, "No candles available for this contract")
        return series
