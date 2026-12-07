from copy import deepcopy
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.analysis import signal_rows
from backend.ase_engine import Config, Pivot, S_CONF, S_DEP, S_ENTRY, S_EXP, S_INV, S_PIN, S_RT, Zone
from backend.main import app, get_market
from backend.market import Candle, CandleSeries, Contract, SECONDS, Toobit
from backend.pine_indicator import ChartReplay, indicator_snapshot
from backend.structure_evidence import PriceArea, StructureEvidence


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
    def test_bos_waits_for_closed_pullback_and_emits_one_signal(self):
        engine = engine_with_level(use_engulfing=True)
        engine.zones.clear()
        engine.pivH.append(Pivot(0, BASE * 1000, 100, 99.8, True, 2, 1, 0, 1, 1))
        engine.pivL.append(Pivot(0, BASE * 1000, 96, 96.2, False, 2, 1, 0, 1, 1))
        engine.structure.areas.append(PriceArea("FVG", 1, 99.8, 100.1, BASE * 1000))
        engine.bkVH = [50.0] * 5
        engine.vol_ok = True
        stage(engine, engine.breakStep, -1, 99.5, 101.0, 99.2, 99.95)
        self.assertFalse(engine.structure.breaks)
        stage(engine, engine.breakStep, 0, 99.9, 101.4, 99.8, 101.2)
        setup, = engine.setups
        self.assertEqual(setup.srcType, 3)
        self.assertEqual(setup.evidence, {"BOS", "FVG"})
        stage(engine, engine.breakStep, 1, 101.2, 102.1, 100.9, 101.5)
        self.assertEqual(len(engine.structure.breaks), 1)
        stage(engine, engine.depStep, 1, 101.2, 102.1, 100.9, 101.5)
        stage(engine, engine.rtStep, 2, 100.6, 100.7, 100.1, 100.2)
        stage(engine, engine.pinStep, 2, 100.6, 100.7, 100.1, 100.2)
        stage(engine, engine.rtStep, 3, 100.1, 101.0, 100.0, 100.9)
        stage(engine, engine.pinStep, 3, 100.1, 101.0, 100.0, 100.9)
        self.assertEqual(setup.state, S_CONF)
        self.assertFalse(engine.signals)
        duplicate = deepcopy(setup)
        duplicate.id = 2
        duplicate.evidence = {"Trendline"}
        engine.setups.append(duplicate)
        stage(engine, engine.confStep, 4, 101.0, 102.1, 100.95, 102.0)
        signal, = engine.signals
        self.assertEqual(signal["src"], "structure break")
        self.assertEqual(signal["pattern"], "ENGULFING")
        self.assertGreater(signal["breakout_volume"], 1)
        self.assertGreater(signal["confidence"], 0)
        self.assertEqual(duplicate.state, S_EXP)
        public, = signal_rows(engine, CONTRACT, "1m")
        self.assertEqual(public["strategy"], "ASE Structure Pullback")
        self.assertEqual(public["evidence"], ["BOS", "FVG"])
        self.assertEqual(public["confidenceScore"], signal["confidence"])
        late = deepcopy(setup)
        late.id, late.state = 3, S_CONF
        engine.setups.append(late)
        stage(engine, engine.confStep, 5, 102, 102.5, 101.9, 102.4)
        self.assertEqual(len(engine.signals), 1)
        self.assertEqual(late.state, S_EXP)
        stage(engine, engine.breakStep, 6, 96.5, 97.0, 94.8, 95.0)
        self.assertEqual([area.kind for area in engine.structure.breaks], ["BOS", "CHoCH"])

    def test_bos_zone_close_invalidates_pending_pullback(self):
        engine = engine_with_level()
        engine.zones.clear()
        engine.pivH.append(Pivot(0, BASE * 1000, 100, 99.8, True, 2, 1, 0, 1, 1))
        engine.pivL.append(Pivot(0, BASE * 1000, 96, 96.2, False, 2, 1, 0, 1, 1))
        stage(engine, engine.breakStep, 0, 99.9, 101.4, 99.8, 101.2)
        setup, = engine.setups
        stage(engine, engine.breakStep, 1, 100, 100.1, 99.6, 99.7)
        self.assertEqual(setup.state, S_INV)
        self.assertFalse(engine.structure.active_breaks)
        self.assertFalse(engine.signals)

    def test_newly_known_swing_on_already_broken_side_requires_fresh_crossing(self):
        structure = StructureEvidence()
        low = Pivot(0, 0, 90, 91, False, 2, 1, 0, 1, 1)
        high = Pivot(1, 1, 100, 99.8, True, 2, 1, 0, 1, 1)
        self.assertIsNotNone(structure.detect_break([high], [low], 105, 2, 1, 0.1, 0.1))
        inner = Pivot(2, 2, 103, 102.8, True, 2, 1, 0, 1, 1)
        self.assertIsNone(structure.detect_break([high, inner], [low], 104, 3, 1, 0.1, 0.1))
        self.assertIsNone(structure.detect_break([high, inner], [low], 102, 4, 1, 0.1, 0.1))
        self.assertIsNotNone(structure.detect_break([high, inner], [low], 104, 5, 1, 0.1, 0.1))

    def test_gap_shrinks_on_partial_fill_and_consolidation_evidences_edges(self):
        structure = StructureEvidence()
        lows = [100, 100, 100, 100, 100, 100]
        highs = [101] * 6
        closes = [100.5] * 6
        opens = closes.copy()
        times = list(range(6))
        structure.update_areas(highs, lows, closes, opens, times, 1, 0.01)
        self.assertEqual(structure.around(100, 100.1, 1, 0), {"Consolidation"})
        for high, low, open_, close in ((103, 100.8, 100.9, 102.8), (104, 102.5, 102.8, 103.5),
                                       (103.5, 102, 103, 103), (102, 101, 102, 101.5)):
            highs.append(high)
            lows.append(low)
            opens.append(open_)
            closes.append(close)
            times.append(len(times))
            structure.update_areas(highs, lows, closes, opens, times, 1, 0.01)
            if low == 102:
                self.assertIn(PriceArea("FVG", 1, 101, 102, 7), structure.areas)
        self.assertNotIn("FVG", structure.around(101.1, 101.9, 1, 0))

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
