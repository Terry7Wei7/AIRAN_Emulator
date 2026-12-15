// src/pages/TopologyBuilder/hooks/useSceneManager.js
// 場景 CRUD：儲存 / 載入 / 刪除 / 新增
import { useState, useEffect, useCallback } from 'react';
import { DEFAULT_SCENE, API_HEADERS } from '../constants';
import { withRuIdentity } from '../utils/ruIdentity';
import { stripUeService } from '../utils/ueFields';

/**
 * useSceneManager
 *
 * @param {Function} setScene
 * @param {Function} setRus
 * @param {Function} setUes
 * @param {Function} setWalls
 * @param {Function} setSelectedId
 * @param {Function} setExported
 *
 * @returns {{
 *   savedScenes, sceneName, setSceneName,
 *   selectedSceneId, selectedSceneName,
 *   saveCurrentScene, loadScene, deleteScene,
 *   handleCreateScene, loadSavedScenes,
 * }}
 */
export function useSceneManager(setScene, setRus, setUes, setWalls, setSelectedId, setExported) {
  const [savedScenes,       setSavedScenes]       = useState([]);
  const [sceneName,         setSceneName]         = useState("");
  const [selectedSceneId,   setSelectedSceneId]   = useState(null);
  const [selectedSceneName, setSelectedSceneName] = useState("");

  // ── 啟動時載入場景清單 ─────────────────────────────────────────
  useEffect(() => { loadSavedScenes(); }, []); // eslint-disable-line

  // ── 載入後端場景清單 ───────────────────────────────────────────
  const loadSavedScenes = useCallback(async () => {
    try {
      const res = await fetch('/api/scenes', { headers: API_HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setSavedScenes(data);
      } else if (data && Array.isArray(data.scenes)) {
        setSavedScenes(data.scenes);
      } else {
        setSavedScenes([]);
      }
    } catch (err) {
      console.error("載入後端場景失敗:", err);
      setSavedScenes([]);
    }
  }, []);

  // ── 儲存（新增 or 更新）────────────────────────────────────────
  const saveCurrentScene = useCallback(async (scene, rus, ues, walls, { projectId, inline = false } = {}) => {
    const name = sceneName.trim();
    if (!name) { alert("請輸入場景名稱"); return; }

    const payload = {
      id:       selectedSceneId,
      name,
      projectId: projectId || undefined,
      sceneJson: JSON.stringify({ ...scene, name }),
      rusJson:   JSON.stringify(rus.map(({ Frequency, ...ru }) => ({
        ...ru, frequency: ru.frequency ?? Frequency ?? scene.freq, plmn: ru.plmn || "99966"
      }))),
      uesJson:   JSON.stringify(ues.map(stripUeService)),
      wallsJson: JSON.stringify(walls),
    };

    try {
      let res;
      if (selectedSceneId) {
        res = await fetch(`/api/scenes/${selectedSceneId}`, {
          method: 'PUT', headers: API_HEADERS, body: JSON.stringify(payload),
        });
      } else {
        res = await fetch('/api/scenes/save', {
          method: 'POST', headers: API_HEADERS, body: JSON.stringify(payload),
        });
      }

      if (res.ok) {
        const saved = await res.json().catch(() => null);
        console.log("儲存場景後端回傳:", saved);
        const savedScene = saved?.scene ?? saved;
        if (savedScene?.rusJson) {
          const savedRus = JSON.parse(savedScene.rusJson);
          if (Array.isArray(savedRus)) setRus(savedRus.map(withRuIdentity));
        }
        const savedId =
          saved?.scene?.id ??
          saved?.id ??
          null;
        if (savedId) {
          setSelectedSceneId(savedId);
          console.log("目前 Scene ID:", savedId);
        }
        //if (saved?.scene?.id) {
          //setSelectedSceneId(saved.scene.id);
        //}
        setSceneName(name);
        setSelectedSceneName(name);
        setScene(prev => ({ ...prev, name }));
        await loadSavedScenes();
        if (!inline) alert(`✅ 場景「${name}」已${selectedSceneId ? "更新" : "儲存"}！`);
        return savedScene;
      } else {
        const errorText = await res.text();
        let message = errorText || `HTTP ${res.status}`;
        try {
          const error = JSON.parse(errorText);
          message = error.message || error.error || message;
        } catch {
          // Non-JSON responses (for example a gateway error) keep their original text.
        }
        throw new Error(message);
      }
    } catch (err) {
      console.error("儲存場景失敗:", err);

      if (inline) throw err;
      alert(`❌ 儲存失敗：${err.message}`);
    }
  }, [sceneName, selectedSceneId, loadSavedScenes, setScene, setRus]);

  // ── 載入指定場景 ───────────────────────────────────────────────
  const loadScene = useCallback((savedScene, { silent = false } = {}) => {
    if (!savedScene) return;

    try {
      // =====================================================
      // 1. Scene
      // =====================================================
      let parsedScene = {};

      try {
        parsedScene = savedScene.sceneJson
          ? JSON.parse(savedScene.sceneJson)
          : {};
      } catch (e) {
        console.warn("sceneJson 解析失敗:", e);
        parsedScene = {};
      }

      // 永遠保證 scene 是 object
      // 舊資料缺少欄位時由 DEFAULT_SCENE 補上
      const loadedScene =
        parsedScene &&
        typeof parsedScene === "object" &&
        !Array.isArray(parsedScene)
          ? {
              ...DEFAULT_SCENE,
              ...parsedScene
            }
          : {
              ...DEFAULT_SCENE
            };


      // =====================================================
      // 2. RU
      // =====================================================
      let parsedRus = [];

      try {
        parsedRus = savedScene.rusJson
          ? JSON.parse(savedScene.rusJson)
          : [];
      } catch (e) {
        console.warn("rusJson 解析失敗:", e);
        parsedRus = [];
      }

      const loadedRus = Array.isArray(parsedRus)
        ? parsedRus.map(({ Frequency, ...ru }) => withRuIdentity({
            ...ru,
            frequency: ru.frequency ?? Frequency ?? loadedScene.freq,
            plmn: ru.plmn || "99966"
          }))
        : [];


      // =====================================================
      // 3. UE
      // =====================================================
      let parsedUes = [];

      try {
        parsedUes = savedScene.uesJson
          ? JSON.parse(savedScene.uesJson)
          : [];
      } catch (e) {
        console.warn("uesJson 解析失敗:", e);
        parsedUes = [];
      }

      const loadedUes = Array.isArray(parsedUes)
        ? parsedUes.map(ue => ({ ...stripUeService(ue), populationSource: ue.populationSource || 'manual', behavior: ue.behavior || { mode: 'inherit' } }))
        : [];


      // =====================================================
      // 4. Walls
      // =====================================================
      let parsedWalls = [];

      try {
        parsedWalls = savedScene.wallsJson
          ? JSON.parse(savedScene.wallsJson)
          : [];
      } catch (e) {
        console.warn("wallsJson 解析失敗:", e);
        parsedWalls = [];
      }

      const loadedWalls = Array.isArray(parsedWalls)
        ? parsedWalls
        : [];


      // =====================================================
      // Debug
      // =====================================================
      console.log("載入場景:", savedScene.name);
      console.log("Scene:", loadedScene);
      console.log("Cell:", loadedRus);
      console.log("UE:", loadedUes);
      console.log("Walls:", loadedWalls);


      // =====================================================
      // 更新 React state
      // =====================================================
      setScene(loadedScene);
      setRus(loadedRus);
      setUes(loadedUes);
      setWalls(loadedWalls);

      setSceneName(savedScene.name || "");
      setSelectedSceneId(savedScene.id);
      setSelectedSceneName(savedScene.name || "");

      setSelectedId(null);
      setExported(null);

      if (!silent) alert(`已載入場景：${savedScene.name}`);

    } catch (err) {
      console.error("載入場景失敗:", err);

      alert(
        `載入場景失敗：${err.message}`
      );
    }

  }, [
    setScene,
    setRus,
    setUes,
    setWalls,
    setSelectedId,
    setExported
  ]);
  // ── 新建場景（清空畫布）────────────────────────────────────────
  const handleCreateScene = useCallback(() => {
    setSelectedSceneId(null);
    setSceneName("");
    setSelectedSceneName("");
    setScene({ ...DEFAULT_SCENE });
    setRus([]);
    setUes([]);
    setWalls([]);
    setSelectedId(null);
    setExported(null);
  }, [setScene, setRus, setUes, setWalls, setSelectedId, setExported]);
  // ── 刪除場景 ───────────────────────────────────────────────────
  const deleteScene = useCallback(async (onDeleted) => {
    if (!selectedSceneId) {
      alert("請先選擇場景");
      return;
    }

    if (!window.confirm(
      `確定刪除「${sceneName}」？此動作不可復原`
    )) {
      return;
    }

    try {

      const res = await fetch(
        `/api/scenes/${selectedSceneId}`,
        {
          method: "DELETE",
          headers: API_HEADERS,
        }
      );

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      // 清空目前畫布
      onDeleted?.();
      handleCreateScene();

      // 重新從 Backend / MySQL 撈
      await loadSavedScenes();

      alert("✅ 已刪除");

    } catch (err) {

      console.error("刪除場景失敗:", err);

      alert(
        `❌ 刪除失敗：${err.message}`
      );
    }

  }, [
    selectedSceneId,
    sceneName,
    handleCreateScene,
    loadSavedScenes
  ]);



  return {
    savedScenes,
    sceneName,         setSceneName,
    selectedSceneId,
    selectedSceneName,
    saveCurrentScene,
    loadScene,
    deleteScene,
    handleCreateScene,
    loadSavedScenes,
  };
}
