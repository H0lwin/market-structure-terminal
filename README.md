# Market Structure Terminal

## Run the Toobit USDT-M MVP locally

Use Python 3.12 and Node.js 22.12+ or 24. From the project root, open two PowerShell terminals.

**Backend**

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

**Frontend**

```powershell
npm ci
npm run dev
```

Open [the terminal](http://localhost:8080). The default provider is the public Toobit USDT-M futures API. No API key is required. API endpoint documentation is available at [the local FastAPI docs](http://127.0.0.1:8000/docs).

- Choose a contract and chart timeframe in the toolbar. Backtesting offers either chart-timeframe feeds or fixed 4h structure with 15m execution.
- REST supplies candle history. The chart subscribes to public candle updates and refreshes from REST as a fallback. ASE replays closed candles using the contract’s tick size. Signals and statistics follow the selected contract and timeframe.
- Backtests run the same engine on historical candles. The date range is inclusive in UTC and capped at 5,000 bars of the finest timeframe. R-multiples exclude fees and funding. Manual signal tracking and settings are saved in the current browser. Backtest run history is kept for the current page session.
- The Overview chart can display ASE entry, stop loss, and target levels. The Chart Workspace displays raw candles.
- In Chart Workspace, enable **ASE v4.1** for the indicator based on `ASE_v4_1_debugged.pine`. Its strategy inputs use the supplied file's defaults and limits. Dashboard, Diagnostics and Statistics show setup stages, data coverage, rejections and simulated outcomes. Web alerts apply while the indicator is open. The replay uses closed Toobit candles, whose history can differ from TradingView's feed.
- For separate hosts, set `VITE_API_BASE_URL` for the frontend and `TERMINAL_ORIGINS` for the backend. Set `VITE_USE_MOCKS=true` to use the demo adapter explicitly.

The original product brief follows.

# Build a Professional Trading Terminal Dashboard

Act as a senior frontend engineer, product designer, and fintech UI/UX architect.

Your task is to design and implement a complete, production-quality trading terminal frontend for a market analysis and signal-generation platform.

This application will initially run as a web application during development and will later be packaged as a Windows desktop application using **Tauri 2**.

The frontend must be architected for future integration with a Python + FastAPI backend.

Do not build a generic admin dashboard. Build a sophisticated trading workstation inspired by the usability and visual quality of TradingView, ATAS, Bloomberg Terminal, Linear, and modern professional fintech applications.

---

# 1. Technology Stack

Use the following stack:

- Vite
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Radix UI
- Lucide React
- TradingView Lightweight Charts
- Zustand for global UI state
- TanStack Query for server state
- TanStack Table for advanced tables
- React Hook Form + Zod for forms
- Framer Motion for subtle animations
- date-fns for date formatting

Use pnpm as the package manager.

Requirements:
- Strict TypeScript.
- Reusable components.
- Modular architecture.
- Clean separation of concerns.
- Avoid unnecessary dependencies.
- Avoid oversized components.
- Keep the application compatible with Tauri 2.
- Do not use Next.js.
- Do not use a backend-dependent rendering architecture.

# 2. Product Overview

The platform is a professional market analysis and trading signal terminal.

Supported markets:

1. Cryptocurrency
2. Forex
3. Gold (XAUUSD)

Initial data providers:
- Toobit API for cryptocurrency market data.
- MT5 / broker data adapter for Forex and XAUUSD.
- Additional providers may be integrated later.

The platform is analysis-only.

It does NOT execute trades or place orders.

Its primary responsibilities are:
- Market monitoring.
- Technical analysis visualization.
- Market structure analysis.
- Trading signal generation display.
- Entry / Stop Loss / Take Profit visualization.
- Signal lifecycle monitoring.
- Risk and reward analysis.
- Historical signal statistics.
- Strategy performance monitoring.
- Data provider monitoring.

# 3. Design Direction

Create a premium dark trading interface.

Visual inspiration:
- TradingView
- ATAS
- Bloomberg Terminal
- Linear
- Vercel
- Modern institutional trading software

Design characteristics:

- Dark charcoal background.
- Neutral gray surfaces.
- Subtle borders.
- High-quality typography.
- Carefully controlled green and red accents.
- Minimal gradients.
- No excessive glassmorphism.
- No unnecessary decorative elements.
- Compact but readable information density.
- Professional spacing and alignment.
- Smooth, subtle transitions.
- Consistent design tokens.

Suggested colors:

Background: #090B10
Sidebar: #0D1017
Panel: #11151D
Elevated Panel: #171C26
Border: #242B38
Primary Text: #E7EAF0
Secondary Text: #929BAA
Muted Text: #606B7C
Bullish: #16C784
Bearish: #EA3943
Warning: #F0B90B
Accent: #6488FF

Use CSS variables for the entire design system.

The interface must look like a serious professional trading product, not a colorful crypto exchange.

# 4. Application Layout

Create a desktop-first responsive layout.

Main structure:

A. Left Sidebar
B. Top Navigation Bar
C. Main Workspace
D. Optional Right Information Panel
E. Bottom Status Bar

## Left Sidebar

Create a collapsible sidebar with:

- Brand logo / application name.
- Overview
- Market Watch
- Trading Chart
- Signals
- Signal Management
- Market Structure
- Liquidity Analysis
- Multi-Timeframe Analysis
- Strategy Statistics
- Backtesting
- Event Calendar
- Data Sources
- System Monitor
- Settings

Each item should have an icon and active state.

The sidebar should support:
- Expanded mode.
- Collapsed icon-only mode.
- Tooltips.
- Smooth transitions.

## Top Navigation

Include:

- Current selected market.
- Market selector.
- Symbol search.
- Timeframe selector.
- Market status.
- Global connection indicator.
- Notifications.
- Theme settings.
- User / application menu.

The top bar must remain compact and functional.

## Bottom Status Bar

Show:

- Data connection status.
- Active provider.
- Last market update.
- Current system time.
- Backend connection status.
- Application version.

Use realistic mock states.

# 5. Overview Dashboard

This is the primary landing page.

Create a professional overview containing:

## Market Summary Cards

- Selected Symbol
- Current Price
- 24h Change
- 24h High
- 24h Low
- Trading Volume
- Market Volatility
- Current Market Condition

Use realistic mock data and clearly separate simulated values from real market data.

## Main Chart

Implement TradingView Lightweight Charts.

Features:

- Candlestick chart.
- Volume histogram.
- Timeframe switching.
- Symbol switching.
- Crosshair.
- Zoom and pan.
- Chart legend.
- Last price line.
- Price scale.
- Time scale.
- Responsive resizing.

Provide overlay layers for:

- BOS
- CHoCH
- MSS
- FVG
- Order Blocks
- Liquidity Zones
- Swing Highs / Lows
- Support / Resistance
- Entry
- Stop Loss
- Take Profit

Overlay visibility must be configurable.

For now, use mock OHLCV data with a clearly defined adapter interface for future backend integration.

Do not fake real-time market data.

## Market Structure Summary

Show:

- Major Trend
- Minor Trend
- Market Phase
- Last BOS
- Last CHoCH
- Protected High
- Protected Low
- Current Structure Bias

Use clear bullish, bearish, and neutral states.

## Active Signals

Display a compact list of the latest signals:

- Symbol
- Direction
- Strategy
- Timeframe
- Entry
- Stop Loss
- Take Profit
- Risk/Reward
- Signal Status
- Creation Time

## Market Watch

Create a watchlist with:

- Symbol
- Price
- Change %
- Trend
- Volatility
- Market Condition

Allow users to add, remove, and search symbols.

# 6. Market Watch Page

Build a complete market monitoring page.

Features:

- Searchable symbol list.
- Market category filters.
- Favorites.
- Sorting.
- Price changes.
- Volume.
- Volatility.
- Trend direction.
- Market condition.
- Selected symbol details.

Market categories:

- Crypto
- Forex
- Metals

Include sample symbols such as:

BTCUSDT, ETHUSDT, SOLUSDT, BNBUSDT, XAUUSD, EURUSD, GBPUSD, USDJPY.

Use mock data and typed data models.

# 7. Trading Chart Page

Create a dedicated advanced chart workspace.

Layout:

- Main chart area.
- Left drawing/tool panel.
- Top chart toolbar.
- Optional right-side analysis panel.
- Bottom event / signal timeline.

Chart features:

- Candlesticks.
- Volume.
- Multiple timeframes.
- Multiple symbols.
- Crosshair.
- Zoom.
- Pan.
- Auto-fit.
- Chart overlays.
- Indicator visibility controls.

Timeframes:

1m, 5m, 15m, 30m, 1h, 4h, 1d, 1w.

Analysis overlays:

- Swing Points
- BOS
- CHoCH
- MSS
- FVG
- Order Blocks
- BSL / SSL
- EQH / EQL
- Liquidity Sweeps
- Support / Resistance

Add an overlay settings panel with individual visibility toggles.

# 8. Signals Center

This is one of the most important sections.

Build a complete signal monitoring interface.

Signal statuses:

- WATCHING
- WAITING CONFIRMATION
- ENTRY READY
- ACTIVE
- PARTIAL TP
- BREAK EVEN
- STOPPED
- TARGET REACHED
- INVALIDATED
- EXPIRED

Each signal card or row must display:

- Signal ID
- Symbol
- Direction
- Strategy
- Timeframe
- Entry Price
- Stop Loss
- TP1
- TP2
- TP3
- Risk/Reward
- Confidence / Quality Score
- Signal Age
- Expiration
- Current Status

Important:

Do not present a structural quality score as a win probability.

Use separate fields for:
- Structure Quality Score
- Historical Win Rate
- Sample Size

These are different measurements.

Provide:

- Active signals.
- Historical signals.
- Search.
- Filters.
- Sorting.
- Signal details drawer.
- Signal status timeline.

# 9. Signal Management

Create a dedicated position and setup management interface.

This application does not execute trades.

It only tracks hypothetical or manually monitored trade setups.

Show:

- Entry Zone
- Stop Loss
- Take Profit levels
- Current Price
- Initial Risk
- Remaining Risk
- Reward Potential
- Risk/Reward Ratio
- Break-even level
- Signal age
- Setup validity

Support lifecycle visualization:

WATCHING → CONFIRMATION → ENTRY READY → ACTIVE → PARTIAL TP → BREAK EVEN → CLOSED

Allow the user to manually update a setup status for simulation and tracking purposes.

Add:
- Trade notes.
- Setup invalidation reason.
- Manual outcome tracking.
- Partial target tracking.
- Historical setup details.

Clearly distinguish simulated tracking from actual executed trades.

# 10. Market Structure Analysis

Create a detailed analysis page.

Sections:

- Major Structure
- Minor Structure
- BOS Events
- CHoCH Events
- MSS Events
- Swing Highs
- Swing Lows
- Protected High / Low
- Trend Direction
- Market Phase
- Structure Quality

Create an event history table.

Each event should include:

- Event ID
- Event Type
- Direction
- Price Level
- Detection Time
- Confirmation Time
- Timeframe
- Status

# 11. Liquidity Analysis

Create a liquidity analysis page.

Show:

- Buy Side Liquidity (BSL)
- Sell Side Liquidity (SSL)
- Equal Highs
- Equal Lows
- Liquidity Sweeps
- Sweep and Reclaim
- Stop Hunt Events
- Liquidity Zones

Include a chart visualization and an event table.

# 12. Multi-Timeframe Analysis

Create a multi-timeframe dashboard.

Display:

- 5m
- 15m
- 30m
- 1h
- 4h
- 1d

For each timeframe show:

- Trend
- Structure Bias
- Momentum
- Market Phase
- Latest BOS
- Latest CHoCH
- Signal Direction

Create a clear alignment matrix.

Avoid representing alignment as guaranteed trade success.

# 13. Strategy Statistics

Create a comprehensive analytics dashboard.

Metrics:

- Total Signals
- Confirmed Signals
- Winning Setups
- Losing Setups
- Win Rate
- Average R
- Expectancy
- Profit Factor
- Maximum Drawdown
- Average Holding Time
- Consecutive Wins
- Consecutive Losses

Charts:

- Equity Curve
- Win/Loss Distribution
- Performance by Strategy
- Performance by Timeframe
- Performance by Market
- Monthly Performance
- Risk/Reward Distribution

Every statistical metric must be based on a defined dataset.

If using mock data, visibly label it as DEMO DATA.

Do not invent actual performance results.

# 14. Backtesting Page

Create a backtesting configuration interface.

Inputs:

- Market
- Symbol
- Timeframe
- Strategy
- Start Date
- End Date
- Initial Capital
- Risk Per Trade
- Maximum Daily Trades
- Risk/Reward Target

Display:

- Run Backtest button.
- Backtest progress.
- Results summary.
- Equity Curve.
- Trade History.
- Drawdown Chart.
- Performance Metrics.

For the first implementation, create the frontend and mock execution workflow only.

Do not pretend that a real backtest has been executed.

Keep the interface ready for a future Python backtesting engine.

# 15. Economic Calendar

Create an economic event calendar.

Display:

- Event Name
- Currency
- Date
- Time
- Impact
- Previous
- Forecast
- Actual

Include filters for:

- High Impact
- Medium Impact
- Low Impact
- Currency

Use mock events and mark them as demo data.

# 16. Data Sources

Create a provider management page.

Providers:

- Toobit
- MetaTrader 5
- Custom Provider

Show:

- Provider Name
- Connection Status
- Data Type
- Last Update
- Latency
- Available Symbols
- Error Status

Provide configuration forms for future integration.

Never expose API secrets in the frontend.

# 17. System Monitor

Create a technical monitoring dashboard.

Display:

- Backend Status
- WebSocket Status
- Database Status
- Redis Status
- Market Data Status
- Last Successful Update
- Active Connections
- Data Latency
- Recent Errors
- Application Runtime

Use mock states initially.

# 18. Settings

Create a complete settings interface.

Sections:

- General
- Appearance
- Chart Preferences
- Default Market
- Default Timeframe
- Signal Preferences
- Notifications
- Data Providers
- Risk Parameters
- Application

Support:
- Dark theme.
- Compact mode.
- Sidebar preferences.
- Chart overlay preferences.
- Notification preferences.

Persist UI preferences locally.

Do not persist sensitive credentials in local storage.

# 19. Component Architecture

Build reusable components.

Suggested structure:

src/
  app/
    App.tsx
    router.tsx
    providers.tsx

  components/
    layout/
    navigation/
    charts/
    market/
    signals/
    analytics/
    tables/
    forms/
    feedback/
    common/

  pages/
    Overview/
    MarketWatch/
    TradingChart/
    Signals/
    SignalManagement/
    MarketStructure/
    Liquidity/
    MultiTimeframe/
    Statistics/
    Backtesting/
    EconomicCalendar/
    DataSources/
    SystemMonitor/
    Settings/

  features/
    market/
    signals/
    structure/
    liquidity/
    analytics/
    providers/

  services/
    api/
    websocket/
    adapters/

  stores/

  hooks/

  types/

  mocks/

  utils/

  styles/

You may improve this architecture when necessary.

# 20. Backend Integration Architecture

Prepare the frontend for a Python FastAPI backend.

Create typed service interfaces for:

- Market Data
- Historical Candles
- WebSocket Market Stream
- Signals
- Signal History
- Market Structure
- Liquidity Events
- Statistics
- Backtesting
- Data Providers
- System Health

Use environment variables for API configuration.

Example:

VITE_API_BASE_URL=http://127.0.0.1:8000

VITE_WS_URL=ws://127.0.0.1:8000/ws

Create an API client and centralized error handling.

Create mock implementations that can later be replaced by real API services without rewriting UI components.

Do not connect to external APIs directly from random components.

# 21. User Experience Requirements

The application must be genuinely interactive.

Implement:

- Functional sidebar navigation.
- Functional tabs.
- Functional filters.
- Functional search.
- Functional sorting.
- Functional modals.
- Functional dropdowns.
- Functional chart controls.
- Functional overlay toggles.
- Functional theme settings.
- Functional collapsible panels.
- Responsive layouts.
- Loading states.
- Empty states.
- Error states.
- Tooltips.
- Toast notifications.

Do not create decorative controls that do nothing.

Use realistic sample data, but label simulated data clearly.

Use appropriate number formatting for prices, percentages, dates, and timestamps.

# 22. Quality Requirements

Prioritize:

1. Professional visual quality.
2. Excellent information hierarchy.
3. Consistent spacing.
4. Reusable components.
5. Strict TypeScript.
6. Performance.
7. Maintainability.
8. Tauri compatibility.
9. Future Python backend integration.

Avoid:

- Generic admin dashboard designs.
- Excessive gradients.
- Excessive rounded cards.
- Oversized typography.
- Random colors.
- Unnecessary animations.
- Fake live data.
- Fake trading performance.
- Hardcoded business logic inside UI components.
- Monolithic React components.
- Placeholder pages with no meaningful implementation.

# 23. Implementation Workflow

Work in phases.

Phase 1:
- Initialize the project.
- Configure Vite, React, TypeScript and Tailwind.
- Establish design tokens.
- Build the main application shell.
- Implement sidebar and navigation.
- Build the overview dashboard.

Phase 2:
- Implement chart workspace.
- Implement Market Watch.
- Implement Signals Center.
- Implement Signal Management.

Phase 3:
- Implement Market Structure.
- Implement Liquidity.
- Implement Multi-Timeframe Analysis.
- Implement Statistics.

Phase 4:
- Implement Backtesting.
- Implement Economic Calendar.
- Implement Data Sources.
- Implement System Monitor.
- Implement Settings.

Phase 5:
- Implement mock service adapters.
- Implement persistent UI preferences.
- Audit responsiveness and accessibility.
- Fix TypeScript errors.
- Test every interactive control.
- Prepare the project for Tauri 2 integration.

# 24. Final Instructions

Before coding:

1. Analyze the requirements.
2. Design the application architecture.
3. Identify dependencies.
4. Define the main data types.
5. Establish the design system.

Then start implementation.

Do not stop after creating a landing page or static mockup.

The final result must be a coherent, multi-page, interactive trading terminal with a consistent design system.

If the full implementation is too large for one pass, complete each phase in order while maintaining a working application.

At the end, provide:
- Project structure.
- Installed dependencies.
- Implemented pages.
- Features completed.
- Features still using mock data.
- Development commands.
- Build commands.
- Tauri integration readiness.

**The goal is to build a real frontend foundation for a professional trading analysis application, not merely a visual prototype.**

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
