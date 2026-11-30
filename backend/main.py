import asyncio
import os
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from .analysis import required_intervals, trade_rows
from .ase_engine import parse_tf
from .market import SECONDS, Timeframe, Toobit
from .pine_indicator import IndicatorOptions, indicator_configuration, indicator_snapshot, replay_indicator


@asynccontextmanager
async def lifespan(app):
    async with httpx.AsyncClient(base_url="https://api.toobit.com", timeout=8) as client:
        app.state.market = Toobit(client)
        yield


app = FastAPI(title="Meridian ASE Terminal", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("TERMINAL_ORIGINS", "http://localhost:8080,http://127.0.0.1:8080").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


def get_market(request: Request) -> Toobit:
    return request.app.state.market


Market = Annotated[Toobit, Depends(get_market)]
class SymbolASEOptions(IndicatorOptions):
    symbol: str


ASEQuery = Annotated[IndicatorOptions, Query()]


@app.get("/api/market/tickers")
async def tickers(market: Market):
    return await market.tickers()


@app.get("/api/market/clock")
async def market_clock(market: Market):
    await market.contracts()
    return {"serverTime": round(market.now() * 1000)}


@app.get("/api/market/candles")
async def candles(market: Market, symbol: str, tf: Timeframe, limit: Annotated[int, Query(ge=1, le=1000)] = 300,
                  before: Annotated[int | None, Query(gt=0, le=253402300799)] = None):
    contract = await market.contract(symbol)
    if before is not None:
        async def load(_):
            return await market.page(contract, tf, limit, end=before * 1000 - 1)
        return await market.cached(("candle-page", contract, tf, limit, before), 3600, load)
    return (await market.candles(contract, tf, 600 if limit <= 600 else limit)).candles[-limit:]


def feed_requirements(timeframe, cfg):
    required = required_intervals(timeframe, cfg)
    context = parse_tf(cfg.ctx_htf_tf) if cfg.ctx_htf_on else None
    if context:
        required.add(context)
    requests = []
    for tf, sec in SECONDS.items():
        if sec not in required:
            continue
        warmup = max(100, cfg.atr_len + 2 * cfg.piv_len)
        if sec == context:
            warmup = max(warmup, cfg.ctx_htf_len * 4 + cfg.ctx_slope_bars)
        requests.append((tf, sec, cfg.lookback + warmup))
    return requests


async def closed_feeds(market, contract, timeframe, cfg):
    intervals = feed_requirements(timeframe, cfg)
    feeds = await asyncio.gather(*(market.candles(contract, t, count) for t, _, count in intervals))
    # Leave a short settling interval so a pre-close snapshot does not enter ASE.
    cutoff = min(series.requested_at for series in feeds) - 2
    closed = {sec: tuple(c for c in series.candles if c.time + sec <= cutoff)
              for (_, sec, _), series in zip(intervals, feeds)}
    if any(len(bars) < 2 * cfg.piv_len + cfg.atr_len + 1 for bars in closed.values()):
        raise HTTPException(422, "The contract has insufficient closed candles for this analysis")
    return closed


@app.get("/api/analysis/{symbol}")
@app.get("/api/indicators/ase-v4/{symbol}")
async def analyze(market: Market, symbol: str, options: ASEQuery):
    contract = await market.contract(symbol)
    cfg = indicator_configuration(options, contract.tick)
    closed = await closed_feeds(market, contract, options.tf, cfg)
    key = ("ase", contract, options.model_dump_json(),
           tuple((sec, hash(bars)) for sec, bars in closed.items()))

    async def compute(_):
        result = await run_in_threadpool(indicator_snapshot, closed, options.tf, cfg, contract)
        return {**result, "options": options.model_dump()}

    return await market.cached(key, 3600, compute)


@app.get("/api/structure/{symbol}/summary")
async def summary(market: Market, symbol: str, options: ASEQuery):
    return (await analyze(market, symbol, options))["summary"]


@app.get("/api/signals")
async def signals(market: Market, query: Annotated[SymbolASEOptions, Query()]):
    options = IndicatorOptions.model_validate(query.model_dump(exclude={"symbol"}))
    return (await analyze(market, query.symbol, options))["signals"]


@app.get("/api/statistics/trades")
async def trades(market: Market, query: Annotated[SymbolASEOptions, Query()]):
    options = IndicatorOptions.model_validate(query.model_dump(exclude={"symbol"}))
    return (await analyze(market, query.symbol, options))["trades"]


class Backtest(BaseModel):
    symbol: str
    timeframe: Timeframe
    start: date
    end: date
    options: dict = Field(default_factory=dict)
    maxDaily: int = Field(ge=1, le=100)


@app.post("/api/backtest")
async def backtest(market: Market, req: Backtest):
    contract = await market.contract(req.symbol)
    now = market.now()
    start = int(datetime.combine(req.start, time.min, timezone.utc).timestamp())
    if req.start > req.end or start >= now or req.end == date.max:
        raise HTTPException(422, "Select a valid historical date range (UTC)")
    end = min(now - 2, datetime.combine(req.end + timedelta(days=1), time.min, timezone.utc).timestamp())
    try:
        options = IndicatorOptions.model_validate({**req.options, "tf": req.timeframe})
    except ValidationError as error:
        raise HTTPException(422, "Invalid ASE backtest options") from error
    cfg = indicator_configuration(options, contract.tick)
    execution_tf = req.timeframe
    intervals = feed_requirements(execution_tf, cfg)
    if (end - start) > cfg.lookback * min(sec for _, sec, _ in intervals):
        raise HTTPException(422, "The date range exceeds the shared ASE lookback on the finest timeframe")
    if (end - start) / min(sec for _, sec, _ in intervals) > 5000:
        raise HTTPException(422, "Select a shorter range. Backtests support 5,000 bars of the finest timeframe")

    async def window(tf, secs, count):
        bars = await market.history(contract, tf, count, int(end * 1000) - 1)
        closed = [c for c in bars if c.time + secs <= end]
        if len(closed) < 2 * cfg.piv_len + cfg.atr_len + 1 or closed[-1].time + secs < start:
            raise HTTPException(422, f"No closed {tf} candles in this date range")
        return closed

    feeds = await asyncio.gather(*(window(t, sec, count) for t, sec, count in intervals))
    def calculate():
        engine, _, _ = replay_indicator(dict(zip((sec for _, sec, _ in intervals), feeds)), execution_tf, cfg)
        return trade_rows(engine, contract, execution_tf, start, req.maxDaily)
    return await run_in_threadpool(calculate)


@app.get("/api/calendar")
async def funding(market: Market, symbol: str):
    contract = await market.contract(symbol)

    async def load(_):
        current, past = await asyncio.gather(
            market.request("/api/v1/futures/fundingRate", symbol=contract.exchange_symbol),
            market.request("/api/v1/futures/historyFundingRate", symbol=contract.exchange_symbol, limit=12),
        )
        rows = [{"at": int(row["settleTime"]) // 1000, "actual": float(row["settleRate"]) * 100,
                 "estimate": None, "period": row["period"]} for row in past]
        rows.extend({"at": int(row["nextFundingTime"]) // 1000, "actual": None,
                     "estimate": float(row["rate"]) * 100, "period": row["period"]} for row in current)
        return sorted(rows, key=lambda row: row["at"], reverse=True)
    return await market.cached(("funding", contract.symbol), 30, load)


async def connection(market, refresh=False):
    try:
        if refresh:
            await market.request("/api/v1/time")
        contracts = await market.contracts()
    except HTTPException:
        contracts = {}
    return {"id": "toobit", "name": "Toobit USDT-M", "dataType": "Public perpetual futures data",
            "status": "offline" if not contracts else "degraded" if market.error else "online",
            "lastUpdate": market.last_update, "latencyMs": market.latency,
            "symbols": len(contracts), "error": market.error}


@app.get("/api/providers")
async def providers(market: Market, refresh: bool = False):
    return [await connection(market, refresh)]


@app.get("/api/health")
async def health(market: Market):
    provider = await connection(market)
    return [
        {"name": "FastAPI", "status": "online", "detail": "Backend is responding", "latencyMs": None},
        {"name": "ASE", "status": "online", "detail": "Engine loaded", "latencyMs": None},
        {"name": provider["name"], "status": provider["status"],
         "detail": provider["error"] or f"{provider['symbols']} active contracts",
         "latencyMs": provider["latencyMs"]},
    ]


@app.get("/api/logs")
async def logs(market: Market):
    return list(market.logs)
