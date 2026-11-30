from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.ase_engine import Config, S_CONF, S_DEP, S_ENTRY, S_EXP, S_INV, S_PIN, S_RT, Zone
from backend.main import app, get_market
from backend.market import Candle, CandleSeries, Contract, SECONDS, Toobit
from backend.pine_indicator import ChartReplay, indicator_snapshot


CONTRACT = Contract("BTCUSDT", "BTC-SWAP", 0.1, 1)
BASE = 1_735_689_600


def stage(engine, handler, index, open_, high, low, close):
    engine.cdT0 = (BASE + index * 60) * 1000
    engine.cdT1 = engine.cdT0 + 60_000
    engine.cdO, engine.cdH, engine.cdL, engine.cdC = open_, high, low, close
    engine.cdA, engine.cdV = 1.0, 100.0
    handler()


def engine_with_level(**options):
    cfg = Config(brk_mode="1 close + quality", brk_min_q=0, z_min_score=0,
                 rt_min_q=0, pin_min_q=0, use_risk_gates=False, debug_assert=True, **options)
    engine = ChartReplay(cfg, 60)
    engine.zones.append(Zone(1, 100, 99.5, True, 0, BASE * 1000, BASE * 1000,
                             0, [0, 1, 2], touches=3))
    return engine


class LifecycleTests(TestCase):
    def test_breakout_pullback_engulfing_and_later_confirmation(self):
        engine = engine_with_level(use_engulfing=True)
        inactive = Zone(2, 98, 97, True, 0, BASE * 1000, BASE * 1000, 0, [0, 1, 2], touches=3, life=3)
        engine.zones.append(inactive)
        stage(engine, engine.breakStep, 0, 99.9, 101.4, 99.8, 101.2)
        self.assertEqual(len(engine.setups), 1)
        setup = engine.setups[0]
        self.assertEqual((setup.state, engine.zones[0].life), (S_DEP, 1))
        self.assertEqual((setup.source_start, setup.source_low, setup.source_high), (BASE * 1000, 99.5, 100))
        stage(engine, engine.depStep, 1, 101.2, 102.1, 100.9, 101.5)
        self.assertEqual(setup.state, S_RT)
        stage(engine, engine.rtStep, 2, 100.6, 100.7, 100.1, 100.2)
        self.assertEqual(setup.state, S_PIN)
        stage(engine, engine.pinStep, 2, 100.6, 100.7, 100.1, 100.2)
        stage(engine, engine.rtStep, 3, 100.1, 101.0, 100.0, 100.9)
        stage(engine, engine.pinStep, 3, 100.1, 101.0, 100.0, 100.9)
        self.assertEqual((setup.state, setup.pattern), (S_CONF, "ENGULFING"))
        stage(engine, engine.confStep, 3, 100.1, 102.0, 100.0, 101.9)
        self.assertFalse(engine.signals)
        stage(engine, engine.confStep, 4, 101.0, 102.1, 100.95, 102.0)
        self.assertEqual(setup.state, S_ENTRY)
        self.assertEqual(len(engine.signals), 1)
        self.assertEqual(engine.signals[0]["entry"], setup.entry)
        self.assertLess(setup.sl, setup.entry)
        self.assertLess(setup.entry, setup.tp1)
        self.assertLess(setup.tp1, setup.tp2)
        stage(engine, engine.trackStep, 5, setup.entry, setup.tp2 + 0.1, setup.entry, setup.tp2)
        self.assertEqual(len(engine.completed_trades), 1)

    def test_default_keeps_pin_bar_and_failed_setups_remain_in_history(self):
        engine = engine_with_level()
        stage(engine, engine.breakStep, 0, 99.9, 101.4, 99.8, 101.2)
        setup = engine.setups[0]
        stage(engine, engine.depStep, 1, 101.2, 102.1, 100.9, 101.5)
        stage(engine, engine.rtStep, 2, 100.6, 100.7, 100.1, 100.2)
        stage(engine, engine.pinStep, 2, 100.6, 100.7, 100.1, 100.2)
        stage(engine, engine.pinStep, 3, 100.1, 101.0, 100.0, 100.9)
        self.assertEqual(setup.state, S_PIN)
        stage(engine, engine.rtStep, 4, 100.1, 100.2, 98.8, 99.0)
        self.assertEqual(setup.state, S_INV)
        self.assertEqual(engine.finished_setups[setup.id].state, S_INV)
        self.assertFalse(engine.signals)
        expiry = engine_with_level(dep_win=1)
        stage(expiry, expiry.breakStep, 0, 99.9, 101.4, 99.8, 101.2)
        stage(expiry, expiry.depStep, 1, 100.1, 100.15, 100.0, 100.1)
        stage(expiry, expiry.depStep, 2, 100.1, 100.15, 100.0, 100.1)
        self.assertEqual(expiry.finished_setups[1].state, S_EXP)


class FixtureMarket(Toobit):
    async def contract(self, symbol):
        return CONTRACT

    async def candles(self, contract, tf, count):
        sec = SECONDS[tf]
        now = BASE + 4 * 86400 + 900
        end = now // sec * sec
        bars = [Candle(end - i * sec, 100, 101, 99, 100, 50) for i in range(min(count, 5200), -1, -1)]
        return CandleSeries(bars, now + 2)


class SnapshotTests(TestCase):
    def test_routes_reuse_replay_and_exclude_open_candle(self):
        market = FixtureMarket(None)
        app.dependency_overrides[get_market] = lambda: market
        self.addCleanup(app.dependency_overrides.pop, get_market)
        params = {"tf": "15m", "lookback": 300, "mode": "manual", "tf_conf": "1h", "use_engulfing": True}
        with TestClient(app) as client, patch("backend.main.indicator_snapshot", wraps=indicator_snapshot) as replay:
            chart = client.get("/api/indicators/ase-v4/BTCUSDT", params=params)
            self.assertEqual(chart.status_code, 200, chart.text[:600])
            analysis = client.get("/api/analysis/BTCUSDT", params=params)
            self.assertEqual(analysis.json(), chart.json())
            for path, key in (("/api/signals", "signals"), ("/api/statistics/trades", "trades")):
                response = client.get(path, params={**params, "symbol": "BTCUSDT"})
                self.assertEqual(response.status_code, 200, response.text[:600])
                self.assertEqual(response.json(), chart.json()[key])
            self.assertEqual(replay.call_count, 1)
        data = chart.json()
        self.assertTrue(data["options"]["use_engulfing"])
        self.assertEqual(data["stages"][-1]["timeframe"].lower(), "1h")
        self.assertEqual(data["confirmationThrough"], BASE + 4 * 86400)
        self.assertEqual(data["stages"][-1]["through"], data["confirmationThrough"])
        self.assertEqual(data["analyzedThrough"]["15m"], BASE + 4 * 86400 + 900)


    def test_default_replays_only_latest_five_thousand_closed_candles(self):
        market = FixtureMarket(None)
        app.dependency_overrides[get_market] = lambda: market
        self.addCleanup(app.dependency_overrides.pop, get_market)
        with TestClient(app) as client:
            response = client.get("/api/analysis/BTCUSDT", params={"tf": "15m"})
        self.assertEqual(response.status_code, 200, response.text[:600])
        result = response.json()
        self.assertEqual(result["options"]["lookback"], 5000)
        self.assertEqual(result["options"]["brk_mode"], "1 close + quality")
        through = BASE + 4 * 86400 + 900
        for stage in result["stages"]:
            self.assertEqual(stage["bars"], 5000)
            self.assertEqual(stage["first"], through - 5000 * 900)
            self.assertEqual(stage["through"], through)

    def test_chart_page_cursor_excludes_boundary(self):
        market = FixtureMarket(None)
        app.dependency_overrides[get_market] = lambda: market
        self.addCleanup(app.dependency_overrides.pop, get_market)
        with TestClient(app) as client, patch.object(market, "page", return_value=[]) as page:
            response = client.get("/api/market/candles", params={
                "symbol": "BTCUSDT", "tf": "15m", "limit": 600, "before": BASE,
            })
        self.assertEqual(response.status_code, 200, response.text[:600])
        self.assertEqual(response.json(), [])
        page.assert_awaited_once_with(CONTRACT, "15m", 600, end=BASE * 1000 - 1)


class HistoryTests(IsolatedAsyncioTestCase):
    async def test_short_provider_page_does_not_end_history(self):
        market = Toobit(None)
        oldest, newest = [Candle(BASE + i * 900, 100, 101, 99, 100, 50) for i in range(2)]
        with patch.object(market, "page", side_effect=[[newest], [oldest]]) as page:
            candles = await market.history(CONTRACT, "15m", 2)
        self.assertEqual(candles, [oldest, newest])
        page.assert_awaited_with(CONTRACT, "15m", 1, newest.time * 1000 - 1)
