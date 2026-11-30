import { runBars } from './vendor/makefun-bars.ts';
/* Vol-Scaled True-Anchor Washout Sniper V105-24h — btc-race-24h-20261130-0200 — chunk $252/bar, k_vol 3.8, anchor -78, TP +247, SL -144, latch arming, one chunk per bar, client_id fill matching */
const MIC = 1000000n; const CHUNK = 252000000n; const KVOL10 = 38; const OFFSET = 78; const TP = 247n; const SL = 144n; const STAGES = 3; const TROUGH_WAIT = 8; const REBOUND = 20; const TRAIL_ARM = 130n; const TRAIL_GIVE = 80n; const COOLDOWN = 120; const WIN_LO = 60; const WIN_HI = 1350; const INS_BAR = 1436; const INS_AMT = 1500000n;
let SYM = 'CBBTC';
const closes: number[] = []; const rets: number[] = []; let open0 = 0; let armed = false; let trough = 0; let troughBar = -1; let stage = 0; let pendId: string | null = null; let pendStage = 0; let shots = 0; let lastSell = -1000; let trades = 0; let peak = 0n; let entered = false;
function sma(n: number): number { const a = closes.slice(-n); let s = 0; for (const v of a) s += v; return a.length ? s / a.length : 0; }
function maxC(n: number): number { const a = closes.slice(-n); let m = 0; for (const v of a) if (v > m) m = v; return m; }
function vol60(): number { const a = rets.slice(-120); if (!a.length) return 0; let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length) * Math.sqrt(60); }
function rAgo(n: number, px: number): number { if (closes.length <= n) return 0; const old = closes[closes.length - 1 - n]; return (px - old) / old * 10000; }
await runBars({
  onHello(state) { const s0 = state.hello.symbols[0]; if (s0) SYM = s0.symbol; },
  onBatch(state, batch) {
    const i = state.seq - state.warmupBars; const c = state.close(SYM); if (c === null) return [];
    const px = Number(c) / 100000; const prev = closes.length ? closes[closes.length - 1] : px; closes.push(px); if (closes.length > 1) rets.push((px - prev) / prev * 10000);
    if (state.warmingUp || i < 0) return [];
    const bar = batch.bars.find((b) => b.symbol === SYM); if (i === 0 && bar) open0 = Number(BigInt(bar.o)) / 100000;
    for (const f of batch.fills) { if (f.status === 'filled') { trades++; if (f.client_id === pendId) { stage = pendStage + 1; pendId = null; } if (f.side === 'sell') { armed = false; trough = 0; troughBar = -1; stage = 0; entered = false; shots++; lastSell = i; peak = 0n; } } else if (f.client_id === pendId) { pendId = null; } }
    if (!armed && stage === 0 && shots < 2 && i >= WIN_LO && i <= WIN_HI && i - lastSell >= COOLDOWN) { const mc = maxC(480); const drop = mc > 0 ? (1 - px / mc) * 10000 : 0; const dyn = Math.max(130, KVOL10 / 10 * vol60()); const anch = Math.min(open0 || px, sma(360)); if (drop >= dyn && px <= anch * (1 - OFFSET / 10000)) { armed = true; trough = px; troughBar = i; } }
    if (armed && px < trough) { trough = px; troughBar = i; }
    const held = state.positions.get(SYM); const qty = held ? held.qty : 0n; const val = held ? state.value(SYM, qty) : 0n; const holding = qty > 0n && val >= MIC;
    if (holding && held) { const gain = (val - held.cost) * 10000n / held.cost; if (gain > peak) peak = gain; if (gain <= -SL || gain >= TP || (peak >= TRAIL_ARM && gain <= peak - TRAIL_GIVE)) return [{ side: 'sell', symbol: SYM, qty: held.qty, max_slippage_bps: 100, client_id: 'x' + i }]; }
    if (stage >= 1 && stage <= STAGES && pendId === null && state.cash >= CHUNK) { const id = 'c' + i + 's' + stage; pendId = id; pendStage = stage; return [{ side: 'buy', symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: id }]; }
    if (!holding && stage === 0 && armed && !entered && i - troughBar >= TROUGH_WAIT && trough > 0) { const reb = (px - trough) / trough * 10000; if (reb >= REBOUND && rAgo(5, px) > 0 && rAgo(30, px) >= -40) { stage = 1; entered = true; const id = 'c' + i + 's1'; pendId = id; pendStage = 1; return [{ side: 'buy', symbol: SYM, notional_quote_units: CHUNK, max_slippage_bps: 30, client_id: id }]; } }
    if (i === INS_BAR && trades === 0 && stage === 0 && state.cash >= 2000000n) return [{ side: 'buy', symbol: SYM, notional_quote_units: INS_AMT, max_slippage_bps: 30, client_id: 'ins1436' }];
    return [];
  },
});
