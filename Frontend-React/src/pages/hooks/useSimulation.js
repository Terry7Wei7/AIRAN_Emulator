import { useState, useCallback, useRef, useEffect } from 'react';
import { initializeUe, isManualUe, moveUe, resizeUePopulation } from '../utils/ueBehavior';
import { inactiveUe, ueActivityAt } from '../utils/ueSchedule';

export function useSimulation(scene, rus, setUes, ueRoute = []) {
  const [isRunning, setIsRunning] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [simulationTime, setSimulationTime] = useState(300);
  const [mobilitySpeed, setMobilitySpeed] = useState(3);
  const [a3Offset, setA3Offset] = useState(3);
  const [timeToTrigger, setTimeToTrigger] = useState(160);
  const [handoverEvents, setHandoverEvents] = useState([]);
  const [movementMode, setMovementMode] = useState('random');
  const [ueTimeline, setUeTimeline] = useState([
    { t: 0, count: 3 }, { t: 60, count: 6 }, { t: 120, count: 4 }, { t: 200, count: 8 },
  ]);
  useEffect(() => {
    const saved = scene.ue_defaults;
    setMovementMode(saved?.mode || 'random');
    setA3Offset(saved?.a3Offset ?? 3);
    setTimeToTrigger(saved?.timeToTrigger ?? 160);
    setMobilitySpeed(saved?.speed ?? 3);
    setSimulationTime(saved?.duration ?? 300);
    setUeTimeline(saved?.timeline || [
      { t: 0, count: 3 }, { t: 60, count: 6 }, { t: 120, count: 4 }, { t: 200, count: 8 },
    ]);
  }, [scene.ue_defaults]);
  const populationRef = useRef({ nextId: 0, anchor: null });
  const configRef = useRef(null);
  configRef.current = { mode: movementMode, speed: mobilitySpeed, route: ueRoute, routes: scene.ue_routes || [], defaultRouteId: scene.default_ue_route_id,
    dlDemand: scene.ue_defaults?.dlDemand ?? 100, ulDemand: scene.ue_defaults?.ulDemand ?? 20, areaW: scene.area_w, areaH: scene.area_h, zones: [], timeline: ueTimeline, duration: simulationTime };
  const targetAt = (timeline, time) => [...timeline].sort((a, b) => a.t - b.t)
    .reduce((count, slot) => time >= slot.t ? slot.count : count, timeline[0]?.count || 0);

  const stepSimulation = useCallback((currentUes, timeSec) => {
    const config = configRef.current;
    return resizeUePopulation(currentUes, targetAt(config.timeline, timeSec), config, populationRef.current)
      .map(ue => {
        const status = ueActivityAt(ue, timeSec, config.duration);
        if (status !== 'active') return inactiveUe(ue, status);
        const moved = ue.active === false ? initializeUe(ue, config) : moveUe(ue, config);
        return { ...moved, active: true, activityStatus: 'active' };
      });
  }, []);
  const startSimulation = useCallback((existingUes = []) => {
    const config = configRef.current;
    populationRef.current = { nextId: 0, anchor: null };
    // Explicit manual UE survive restarts. Legacy fixed UE retain the old anchor behavior.
    const retained = config.mode === 'static' || (config.mode === 'random' && config.zones.length) ? existingUes : existingUes.filter(isManualUe);
    const initial = resizeUePopulation(retained, targetAt(config.timeline, 0), config, populationRef.current)
      .map(ue => {
        const initial = initializeUe(ue, config), status = ueActivityAt(ue, 0, config.duration);
        return status === 'active' ? { ...initial, active: true, activityStatus: status } : inactiveUe(initial, status);
      });
    setCurrentTime(0); setHandoverEvents([]); setUes(initial); setIsRunning(true);
    return initial;
  }, [setUes]);
  const resetSimulation = useCallback(() => {
    setIsRunning(false); setCurrentTime(0); setHandoverEvents([]);
    populationRef.current = { nextId: 0, anchor: null };
    setUes([]);
  }, [setUes]);
  const stopSimulation = useCallback(() => setIsRunning(false), []);
  const recordHandovers = useCallback((before, after, time) => {
    const events = after.filter(ue => {
      const old = before.find(item => item.id === ue.id);
      return old?.servingRuId && old.servingRuId !== ue.servingRuId && ue.handoverTriggered;
    }).map(ue => ({ time, ueId: ue.id, from: ue.handoverFromRuId, to: ue.handoverTargetRuId, rsrpDiff: ue.handoverRsrpDiffDb }));
    if (events.length) setHandoverEvents(prev => [...prev, ...events].slice(-50));
  }, []);
  return { isRunning, currentTime, setCurrentTime, simulationTime, setSimulationTime,
    ueTimeline, setUeTimeline, mobilitySpeed, setMobilitySpeed, movementMode, setMovementMode,
    a3Offset, setA3Offset, timeToTrigger, setTimeToTrigger, handoverEvents, recordHandovers,
    restoreSimulation: (running, tick) => { setIsRunning(running); setCurrentTime(tick); },
    startSimulation, stopSimulation, resetSimulation, stepSimulation };
}
