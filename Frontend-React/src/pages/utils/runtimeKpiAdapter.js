export function runtimeToKpi(input) {
  const runtimes = Array.isArray(input)
    ? input
    : input
      ? [input]
      : [];

  const rus = [];
  const ues = [];

  // ============================================
  // Merge all simulation_state
  // ============================================
  runtimes.forEach((runtime) => {
    const data = runtime?.data ?? runtime;

    (data?.rus ?? []).forEach((ru) => {
      rus.push({
        ...ru,
        sceneId: runtime.sceneId,
        tick: runtime.tick
      });
    });

    (data?.ues ?? []).forEach((ue) => {
      ues.push({
        ...ue,
        sceneId: runtime.sceneId,
        tick: runtime.tick
      });
    });
  });

  // ============================================
  // RU lookup
  // ============================================
  const ruMap = new Map();

  rus.forEach((ru) => {
    ruMap.set(
      `${ru.sceneId}:${ru.id}`,
      ru
    );
  });

  // ============================================
  // gNB grouping
  // ============================================
  const gnbMap = new Map();

  rus.forEach((ru) => {
    const key = String(ru.gnb_id);

    if (!gnbMap.has(key)) {
      gnbMap.set(key, {
        gnbId: ru.gnb_id,
        rus: [],
        ues: []
      });
    }

    gnbMap.get(key).rus.push(ru);
  });

  ues.forEach((ue) => {
    const servingRu = ruMap.get(
      `${ue.sceneId}:${ue.servingRuId}`
    );

    if (!servingRu) return;

    const gnb =
      gnbMap.get(String(servingRu.gnb_id));

    if (gnb) {
      gnb.ues.push(ue);
    }
  });

  const avg = (arr) => {
    const values = arr
      .map(Number)
      .filter(Number.isFinite);

    if (!values.length) return 0;

    return (
      values.reduce((a, b) => a + b, 0) /
      values.length
    );
  };

  // ============================================
  // gNB KPI
  // ============================================
  const gnbs =
    Array.from(gnbMap.values()).map((g) => {
      const dl =
        g.ues.reduce(
          (sum, ue) =>
            sum + Number(ue.dlThroughput ?? 0),
          0
        );

      const ul =
        g.ues.reduce(
          (sum, ue) =>
            sum + Number(ue.ulThroughput ?? 0),
          0
        );

      const prbDl =
        avg(g.ues.map((u) => u.rbUtilDl));

      const prbUl =
        avg(g.ues.map((u) => u.rbUtilUl));

      return {
        gnbId: `gnb-${g.gnbId}`,
        numericGnbId: g.gnbId,

        ruCount: g.rus.length,
        ueCount: g.ues.length,

        prbAvail: 273,

        prbDlPct:
          Number(prbDl.toFixed(1)),

        prbUlPct:
          Number(prbUl.toFixed(1)),

        prbUsedDl:
          Math.round(273 * prbDl / 100),

        prbUsedUl:
          Math.round(273 * prbUl / 100),

        thpDlMbps:
          Number(dl.toFixed(2)),

        thpUlMbps:
          Number(ul.toFixed(2)),

        rsrpAvg:
          Number(
            avg(
              g.ues.map(
                (u) => u.calculatedRsrp
              )
            ).toFixed(2)
          ),

        sinrAvg:
          Number(
            avg(
              g.ues.map(
                (u) => u.calculatedSinr
              )
            ).toFixed(2)
          )
      };
    });

  // ============================================
  // UE normalized data
  // ============================================
  const normalizedUes =
    ues.map((u) => ({
      ...u,

      uniqueId:
        `${u.sceneId}:${u.id}`,

      ueId:
        u.id,

      rsrp:
        Number(u.calculatedRsrp ?? -120),

      sinr:
        Number(u.calculatedSinr ?? -20),

      interfered:
        Number(u.calculatedSinr ?? 0) < 0
    }));

  // ============================================
  // Serving RU distribution
  // ============================================
  const servingRuDistribution = {};

  normalizedUes.forEach((u) => {
    const key =
      `S${u.sceneId}-${u.servingRuId || 'Unknown'}`;

    servingRuDistribution[key] =
      (servingRuDistribution[key] || 0) + 1;
  });

  // ============================================
  // RSRP distribution
  // ============================================
  const rsrpDistribution = {
    Excellent: 0,
    Good: 0,
    Fair: 0,
    Poor: 0
  };

  normalizedUes.forEach((u) => {
    if (u.rsrp >= -80) {
      rsrpDistribution.Excellent++;
    } else if (u.rsrp >= -90) {
      rsrpDistribution.Good++;
    } else if (u.rsrp >= -100) {
      rsrpDistribution.Fair++;
    } else {
      rsrpDistribution.Poor++;
    }
  });

  // ============================================
  // SINR distribution
  // ============================================
  const sinrDistribution = {
    Excellent: 0,
    Good: 0,
    Fair: 0,
    Poor: 0
  };

  normalizedUes.forEach((u) => {
    if (u.sinr >= 20) {
      sinrDistribution.Excellent++;
    } else if (u.sinr >= 13) {
      sinrDistribution.Good++;
    } else if (u.sinr >= 0) {
      sinrDistribution.Fair++;
    } else {
      sinrDistribution.Poor++;
    }
  });

  // ============================================
  // PRB distribution by gNB
  // ============================================
  const prbDistribution = {};

  gnbs.forEach((g) => {
    prbDistribution[g.gnbId] =
      g.prbDlPct;
  });

  return {
    runtimeCount: runtimes.length,

    totalGnbCount: gnbs.length,
    totalRuCount: rus.length,
    totalUeCount: normalizedUes.length,

    avgRsrp:
      Number(
        avg(
          normalizedUes.map((u) => u.rsrp)
        ).toFixed(2)
      ),

    avgSinr:
      Number(
        avg(
          normalizedUes.map((u) => u.sinr)
        ).toFixed(2)
      ),

    totalDlThroughput:
      normalizedUes.reduce(
        (sum, u) =>
          sum + Number(u.dlThroughput ?? 0),
        0
      ),

    totalUlThroughput:
      normalizedUes.reduce(
        (sum, u) =>
          sum + Number(u.ulThroughput ?? 0),
        0
      ),

    servingRuDistribution,
    rsrpDistribution,
    sinrDistribution,
    prbDistribution,

    gnbs,
    ues: normalizedUes,

    alerts: []
  };
}