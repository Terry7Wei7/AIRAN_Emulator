// SimulationEngine.js
// ============================================================
// 情境模擬引擎
//
// 職責：
//   1. UE 數量隨時間動態增減（依使用者設定的時間曲線）
//   2. Random Waypoint 移動模型（UE 隨機移動、暫停、再移動）
//   3. A3 Handover 引擎（TTT + Hysteresis，3GPP 36.331/38.331）
//   4. RSRP / SINR 即時計算（每個 tick 重算）
// ============================================================

// ── 3GPP Path Loss 計算（與後端 SimulatorService 一致）────────
const calcRsrp = (ru, ue, txPowerDbm, nPrb, freqGhz = 3.5) => {
  const dx = ru.x - ue.x;
  const dy = ru.y - ue.y;
  const dz = (ru.height || 5) - 1.5;
  const d3d = Math.max(Math.sqrt(dx*dx + dy*dy + dz*dz), 10);
  const pathLoss = 35.3 * Math.log10(d3d) + 22.4 + 21.3 * Math.log10(freqGhz)
                   - 0.3 * (1.5 - 1.5);
  const rbTxPower = txPowerDbm - 10 * Math.log10(Math.max(nPrb, 1));
  const antGain = ru.ant_gain || 0;
  return rbTxPower - pathLoss + antGain;
};

const calcSinr = (targetRsrp, allRsrps, noiseFloorDbm) => {
  const signalW = dbmToWatt(targetRsrp);
  const noiseW  = dbmToWatt(noiseFloorDbm);
  const intfW   = allRsrps.reduce((acc, r) => {
    if (Math.abs(r - targetRsrp) > 0.01) acc += dbmToWatt(r);
    return acc;
  }, 0);
  return wattToDb(signalW / (intfW + noiseW));
};

const dbmToWatt = dbm => Math.pow(10, (dbm - 30) / 10);
const wattToDb  = r   => 10 * Math.log10(Math.max(r, 1e-30));

// ── Random Waypoint 移動模型 ───────────────────────────────────
class UeMover {
  constructor(id, x, y, areaW, areaH, speed) {
    this.id       = id;
    this.x        = x;
    this.y        = y;
    this.areaW    = areaW;
    this.areaH    = areaH;
    this.speed    = speed;      // m/s
    this.targetX  = x;
    this.targetY  = y;
    this.pauseMs  = 0;
    this._pickNewTarget();
  }

  _pickNewTarget() {
    this.targetX = Math.random() * this.areaW;
    this.targetY = Math.random() * this.areaH;
    // 隨機暫停 0~3 秒
    this.pauseMs = Math.random() * 3000;
  }

  // dt = 毫秒
  step(dt) {
    if (this.pauseMs > 0) {
      this.pauseMs -= dt;
      return;
    }
    const dx    = this.targetX - this.x;
    const dy    = this.targetY - this.y;
    const dist  = Math.sqrt(dx*dx + dy*dy);
    const step  = (this.speed * dt) / 1000;   // 轉換成 m

    if (dist <= step) {
      this.x = this.targetX;
      this.y = this.targetY;
      this._pickNewTarget();
    } else {
      this.x += (dx / dist) * step;
      this.y += (dy / dist) * step;
    }
    // 邊界夾緊
    this.x = Math.max(0, Math.min(this.areaW, this.x));
    this.y = Math.max(0, Math.min(this.areaH, this.y));
  }
}

// ── A3 Handover 狀態機 ────────────────────────────────────────
// 每個 UE 獨立維護一個 A3 狀態（candidate + TTT 計時器）
class A3Machine {
  constructor(cfg) {
    // cfg: { a3Offset, hysteresis, tttMs }
    this.a3Offset   = cfg.a3Offset   ?? 3.0;
    this.hysteresis = cfg.hysteresis ?? 1.0;
    this.tttMs      = cfg.tttMs      ?? 40;   // 預設 40ms TTT（模擬加速版）
    this.candidate  = null;   // 候選 HO target ru_id
    this.tttElapsed = 0;
  }

  // rsrpMap: { ru_id: rsrp }，servingId: 目前 serving ru_id
  // 回傳 null（不換手）或 newServingId（觸發換手）
  update(rsrpMap, servingId, dt) {
    const servingRsrp = rsrpMap[servingId] ?? -140;
    const threshold   = servingRsrp + this.a3Offset + this.hysteresis;

    // 找最強鄰居
    let bestId = null, bestRsrp = -Infinity;
    for (const [ruId, rsrp] of Object.entries(rsrpMap)) {
      if (ruId !== servingId && rsrp > bestRsrp) {
        bestRsrp = rsrp; bestId = ruId;
      }
    }

    const triggerA3 = bestId && bestRsrp >= threshold;

    if (triggerA3) {
      if (this.candidate !== bestId) {
        this.candidate  = bestId;
        this.tttElapsed = 0;
      } else {
        this.tttElapsed += dt;
        if (this.tttElapsed >= this.tttMs) {
          // TTT 到期 → 執行換手
          this.candidate  = null;
          this.tttElapsed = 0;
          return bestId;   // new serving
        }
      }
    } else {
      this.candidate  = null;
      this.tttElapsed = 0;
    }
    return null;
  }
}

// ── UE 數量時間曲線解析 ───────────────────────────────────────
// points: [{ t: 0, count: 5 }, { t: 30, count: 20 }, ...]  t 單位秒
export const interpUeCount = (points, elapsedSec) => {
  if (!points || points.length === 0) return 0;
  if (points.length === 1) return points[0].count;
  const sorted = [...points].sort((a, b) => a.t - b.t);
  if (elapsedSec <= sorted[0].t)  return sorted[0].count;
  if (elapsedSec >= sorted[sorted.length - 1].t) return sorted[sorted.length - 1].count;
  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i], p1 = sorted[i + 1];
    if (elapsedSec >= p0.t && elapsedSec <= p1.t) {
      const ratio = (elapsedSec - p0.t) / (p1.t - p0.t);
      return Math.round(p0.count + ratio * (p1.count - p0.count));
    }
  }
  return sorted[sorted.length - 1].count;
};

// ── SimulationEngine 主類 ─────────────────────────────────────
export class SimulationEngine {
  constructor(rus, cfg) {
    this.rus   = rus;   // RU 清單（帶位置）
    this.cfg   = {
      speedMin     : cfg.speedMin   ?? 0.5,    // m/s
      speedMax     : cfg.speedMax   ?? 2.0,
      txPowerDbm   : cfg.txPowerDbm ?? 23,
      nPrb         : cfg.nPrb       ?? 273,
      freqGhz      : cfg.freqGhz    ?? 3.5,
      noiseFloorDbm: cfg.noiseFloorDbm ?? -107,
      a3Offset     : cfg.a3Offset   ?? 3.0,
      hysteresis   : cfg.hysteresis ?? 1.0,
      tttMs        : cfg.tttMs      ?? 40,
      areaW        : cfg.areaW      ?? 100,
      areaH        : cfg.areaH      ?? 60,
      ueCountPoints: cfg.ueCountPoints ?? [{ t: 0, count: 5 }],
      simSpeedX    : cfg.simSpeedX  ?? 1,     // 模擬倍速（1~20）
    };

    this.movers    = new Map();   // id → UeMover
    this.a3Map     = new Map();   // id → A3Machine
    this.servingMap= new Map();   // id → ru_id
    this.ueStates  = new Map();   // id → { rsrp, sinr, ... }
    this.hoLog     = [];          // Handover 事件記錄
    this.elapsedMs = 0;
    this._ueCounter = 0;
  }

  // 對外取得目前所有 UE 狀態（供 React 渲染）
  getSnapshot() {
    const ues = [];
    for (const [id, mover] of this.movers) {
      const state   = this.ueStates.get(id) ?? {};
      const serving = this.servingMap.get(id);
      ues.push({
        id,
        x        : Math.round(mover.x * 10) / 10,
        y        : Math.round(mover.y * 10) / 10,
        speed    : mover.speed,
        servingRuId : serving,
        rsrp     : state.rsrp   ?? -100,
        sinr     : state.sinr   ?? 0,
        rsrpMap  : state.rsrpMap ?? {},
        hoCandidate: this.a3Map.get(id)?.candidate ?? null,
      });
    }
    return {
      ues,
      elapsedSec: Math.round(this.elapsedMs / 100) / 10,
      hoLog     : [...this.hoLog].slice(-50),  // 最近 50 筆
    };
  }

  // 每個動畫 frame 呼叫一次
  // realDtMs = 真實經過毫秒；simSpeedX 倍速
  tick(realDtMs) {
    const dtMs        = realDtMs * this.cfg.simSpeedX;
    this.elapsedMs   += dtMs;
    const elapsedSec  = this.elapsedMs / 1000;

    // 1. 調整 UE 數量
    const targetCount = interpUeCount(this.cfg.ueCountPoints, elapsedSec);
    this._adjustUeCount(targetCount);

    // 2. 移動所有 UE
    for (const mover of this.movers.values()) mover.step(dtMs);

    // 3. 計算每個 UE 的 RSRP / SINR / A3
    for (const [id, mover] of this.movers) {
      const rsrpMap = {};
      for (const ru of this.rus) {
        rsrpMap[ru.id] = calcRsrp(
          ru, mover,
          this.cfg.txPowerDbm,
          this.cfg.nPrb,
          this.cfg.freqGhz
        );
      }

      // 若還沒有 serving，選最強
      if (!this.servingMap.has(id)) {
        const best = Object.entries(rsrpMap)
          .sort((a, b) => b[1] - a[1])[0];
        if (best) this.servingMap.set(id, best[0]);
      }

      const servingId  = this.servingMap.get(id);
      const servingRsrp= rsrpMap[servingId] ?? -140;
      const allRsrps   = Object.values(rsrpMap);
      const sinr       = calcSinr(servingRsrp, allRsrps, this.cfg.noiseFloorDbm);

      this.ueStates.set(id, { rsrp: Math.round(servingRsrp * 10) / 10, sinr: Math.round(sinr * 10) / 10, rsrpMap });

      // A3 Handover
      const a3 = this.a3Map.get(id);
      const newServing = a3?.update(rsrpMap, servingId, dtMs);
      if (newServing) {
        this.hoLog.push({
          time       : elapsedSec.toFixed(1),
          ueId       : id,
          fromRu     : servingId,
          toRu       : newServing,
          rsrpFrom   : Math.round(rsrpMap[servingId] * 10) / 10,
          rsrpTo     : Math.round(rsrpMap[newServing] * 10) / 10,
        });
        this.servingMap.set(id, newServing);
      }
    }
  }

  _adjustUeCount(targetCount) {
    const current = this.movers.size;
    if (current < targetCount) {
      for (let i = current; i < targetCount; i++) this._spawnUe();
    } else if (current > targetCount) {
      const ids = [...this.movers.keys()];
      for (let i = targetCount; i < current; i++) {
        const id = ids[i];
        this.movers.delete(id);
        this.a3Map.delete(id);
        this.servingMap.delete(id);
        this.ueStates.delete(id);
      }
    }
  }

  _spawnUe() {
    this._ueCounter++;
    const id    = `SIM-UE${this._ueCounter}`;
    const speed = this.cfg.speedMin +
                  Math.random() * (this.cfg.speedMax - this.cfg.speedMin);
    const x = Math.random() * this.cfg.areaW;
    const y = Math.random() * this.cfg.areaH;

    this.movers.set(id, new UeMover(id, x, y, this.cfg.areaW, this.cfg.areaH, speed));
    this.a3Map.set(id, new A3Machine({
      a3Offset  : this.cfg.a3Offset,
      hysteresis: this.cfg.hysteresis,
      tttMs     : this.cfg.tttMs,
    }));
  }
}
