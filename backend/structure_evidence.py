from dataclasses import dataclass, replace


@dataclass(frozen=True)
class PriceArea:
    kind: str
    direction: int
    low: float
    high: float
    start: int

    def overlaps(self, low, high):
        return self.low <= high and low <= self.high


class StructureEvidence:
    def __init__(self):
        self.areas = []
        self.breaks = []
        self.active_breaks = []
        self.broken = {}
        self.bias = 0
        self.protected = {}
        self.previous_close = None

    def update_areas(self, highs, lows, closes, opens, times, atr, tick):
        high, low, now = highs[-1], lows[-1], times[-1]
        active = []
        for area in self.areas:
            if area.kind == "Consolidation":
                if area.start >= times[max(0, len(times) - 24)]:
                    active.append(area)
            elif area.direction == 1 and low > area.low:
                active.append(replace(area, high=min(area.high, low)))
            elif area.direction == -1 and high < area.high:
                active.append(replace(area, low=max(area.low, high)))
        self.areas = active
        if len(highs) >= 3 and abs(closes[-2] - opens[-2]) >= 0.6 * atr:
            gap = max(tick, 0.1 * atr)
            if low - highs[-3] >= gap and closes[-2] > opens[-2]:
                self.areas.append(PriceArea("FVG", 1, highs[-3], low, now))
            elif lows[-3] - high >= gap and closes[-2] < opens[-2]:
                self.areas.append(PriceArea("FVG", -1, high, lows[-3], now))
        if len(highs) >= 6:
            floor, ceiling = min(lows[-6:]), max(highs[-6:])
            if tick <= ceiling - floor <= 2 * atr:
                new = PriceArea("Consolidation", 0, floor, ceiling, now)
                previous = next((area for area in reversed(self.areas)
                                 if area.kind == new.kind and area.overlaps(floor, ceiling)), None)
                if previous is None:
                    self.areas.append(new)
        self.areas = self.areas[-60:]

    def around(self, low, high, direction, tolerance):
        evidence = set()
        for area in self.areas:
            if area.kind == "FVG":
                if area.direction == direction and area.overlaps(low - tolerance, high + tolerance):
                    evidence.add("FVG")
            else:
                if any(low - tolerance <= edge <= high + tolerance for edge in (area.low, area.high)):
                    evidence.add("Consolidation")
        return evidence

    def detect_break(self, highs, lows, close, time, atr, tick, buffer):
        previous_close, self.previous_close = self.previous_close, close
        self.active_breaks = [area for area in self.active_breaks
                              if (close >= area.low if area.direction == 1 else close <= area.high)]
        if not highs or not lows:
            return None
        if self.bias == 0 and min(len(highs), len(lows)) >= 2:
            if highs[-1].price > highs[-2].price and lows[-1].price > lows[-2].price:
                self.bias = 1
            elif highs[-1].price < highs[-2].price and lows[-1].price < lows[-2].price:
                self.bias = -1
        for direction, pivots, opposite in ((1, highs, lows), (-1, lows, highs)):
            swing = self.protected.get(direction, pivots[-1])
            if swing.tm <= self.broken.get(direction, -1):
                continue
            threshold = max(tick, buffer * atr)
            if direction * (close - swing.price) < threshold:
                continue
            if previous_close is not None and direction * (previous_close - swing.price) >= threshold:
                continue
            kind = "CHoCH" if self.bias == -direction else "BOS"
            self.bias = direction
            self.broken[direction] = swing.tm
            protected = opposite[-1]
            self.protected = ({-direction: protected}
                              if protected.tm > self.broken.get(-direction, -1) else {})
            edge = swing.price - direction * max(tick, min(0.35 * atr, abs(swing.price - swing.bodyEdge)))
            area = PriceArea(kind, direction, min(edge, swing.price), max(edge, swing.price), time)
            self.breaks.append(area)
            self.active_breaks.append(area)
            self.active_breaks = self.active_breaks[-20:]
            return area, swing
        return None
