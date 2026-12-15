import { cellDisplay } from '../../utils/cellDisplay';
import React, { useEffect, useRef, useState } from 'react';
import TopologyNodeTooltip from './TopologyNodeTooltip';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { zoneOutline, ruCoverageRadius } from '../utils/ueZones';
import { positiveDimension, wallGeometry } from '../utils/scene3d';
import { coveragePixels } from '../utils/sionnaCoverage';
import { PATH_STYLES } from '../utils/ueRadioInspection';
import { wallMaterial } from '../utils/wallMaterials';

function disposeGroup(group) {
  group.traverse(object => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => { material?.map?.dispose(); material?.dispose(); });
  });
  group.clear();
}
function label(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const context = canvas.getContext('2d');
  context.font = 'bold 38px sans-serif'; context.textAlign = 'center';
  context.fillStyle = color; context.fillText(text, 256, 58);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(7, 1.32, 1); return sprite;
}
export default function Topology3D({ areaW, areaH, walls, rus, ues, layers = {}, routeLines = [], selectedId, onSelect, isActive, zones = [], multipaths = [], coverage, coverageLoading, coverageError, showHeatmap, heatmapMetric = 'rsrp', heatmapOpacity = .35 }) {
  const host = useRef(null), view = useRef(null), select = useRef(onSelect);
  select.current = onSelect;
  const [hovered, setHovered] = useState(null);
  const [error, setError] = useState('');
  const [transparent, setTransparent] = useState(true);
  useEffect(() => {
    setHovered(null);
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch (failure) { setError('此瀏覽器無法啟用 WebGL，請使用 2D 編輯畫布。'); return; }
    const element = host.current;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - 0.01;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    element.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 2.5));
    const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(30, 100, 50); scene.add(light);
    const structure = new THREE.Group(), nodes = new THREE.Group(), heatmap = new THREE.Group(), rays = new THREE.Group(), zoneLayer = new THREE.Group(); scene.add(structure, nodes, heatmap, rays, zoneLayer);
    const reset = () => {
      const width = positiveDimension(areaW, 100), depth = positiveDimension(areaH, 60), size = Math.max(width, depth);
      controls.target.set(width / 2, 0, depth / 2);
      camera.position.set(width / 2 + size * 0.75, size, depth / 2 + size * 0.9);
      controls.update();
    };
    reset();
    const resize = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize); observer.observe(element); resize();
    let down = null, pointer = null, hoverKey = null;
    const ray = new THREE.Raycaster();
    const clearHover = () => { pointer = null; hoverKey = null; setHovered(null); renderer.domElement.style.cursor = ''; };
    const pick = (x, y) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), camera);
      return ray.intersectObjects(nodes.children).find(item => item.object.userData.id)?.object.userData || null;
    };
    const updateHover = () => {
      if (!pointer || down) return;
      const hit = pick(...pointer), key = hit ? `${hit.kind}:${hit.id}` : null;
      if (key !== hoverKey) { hoverKey = key; setHovered(hit ? { id: hit.id, kind: hit.kind } : null); }
      renderer.domElement.style.cursor = hit ? 'pointer' : '';
    };
    const pointerMove = event => {
      if (event.buttons) { clearHover(); return; }
      pointer = [event.clientX, event.clientY]; updateHover();
    };
    const pointerDown = event => { clearHover(); down = [event.clientX, event.clientY]; };
    const pointerUp = event => {
      const start = down; down = null;
      if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
      const hit = pick(event.clientX, event.clientY);
      if (hit) select.current?.(hit.id);
    };
    const pointerLeave = () => { down = null; clearHover(); };
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    renderer.domElement.addEventListener('pointermove', pointerMove);
    renderer.domElement.addEventListener('pointerleave', pointerLeave);
    renderer.domElement.addEventListener('pointercancel', pointerLeave);
    view.current = { renderer, scene, camera, controls, structure, nodes, heatmap, rays, zoneLayer, reset, updateHover, clearHover };
    return () => {
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      renderer.domElement.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('pointerleave', pointerLeave);
      renderer.domElement.removeEventListener('pointercancel', pointerLeave);
      renderer.setAnimationLoop(null); observer.disconnect(); controls.dispose();
      disposeGroup(structure); disposeGroup(nodes); disposeGroup(heatmap); disposeGroup(rays); disposeGroup(zoneLayer); renderer.dispose(); renderer.domElement.remove(); view.current = null;
    };
  }, [areaW, areaH]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    if (!isActive) current.clearHover();
    current.renderer.setAnimationLoop(isActive ? () => { current.controls.update(); current.updateHover(); current.renderer.render(current.scene, current.camera); } : null);
  }, [isActive, areaW, areaH]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    const group = current.structure; disposeGroup(group);
    const width = positiveDimension(areaW, 100), depth = positiveDimension(areaH, 60);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ color: '#173b46', side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(width / 2, -0.02, depth / 2); group.add(floor);
    const grid = new THREE.GridHelper(Math.max(width, depth), Math.min(200, Math.ceil(Math.max(width, depth) / 2)), '#7395a2', '#416477');
    grid.position.set(width / 2, 0, depth / 2); group.add(grid);
    (layers.walls === false ? [] : walls).forEach(wall => {
      const geometry = wallGeometry(wall); if (!geometry) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(geometry.length, geometry.height, geometry.thickness), new THREE.MeshStandardMaterial({ color: wallMaterial(wall).color, transparent, opacity: transparent ? 0.45 : 1, depthWrite: !transparent }));
      mesh.position.set(geometry.x, geometry.height / 2, geometry.z); mesh.rotation.y = geometry.rotation; group.add(mesh);
    });
    routeLines.forEach(route => {
      if (!route.points?.length) return;
      const geometry = new THREE.BufferGeometry().setFromPoints(route.points.map(point => new THREE.Vector3(point.x, 0.08, point.y)));
      group.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: route.color || '#8b5cf6' })));
    });
  }, [areaW, areaH, walls, transparent, routeLines, layers.walls]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    const group = current.heatmap; disposeGroup(group);
    if (!showHeatmap || !coverage) return;
    const texture = new THREE.DataTexture(coveragePixels(coverage, heatmapMetric), coverage.columns, coverage.rows, THREE.RGBAFormat);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
    texture.flipY = false; texture.needsUpdate = true;
    const geometry = new THREE.PlaneGeometry(areaW, areaH);
    // After -PI/2 rotation, PlaneGeometry V=1 maps to z=0. Reverse V so data row 0 maps to scene y=0.
    const uv = geometry.attributes.uv;
    for (let index = 0; index < uv.count; index++) uv.setY(index, 1 - uv.getY(index));
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: heatmapOpacity,
      side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(areaW / 2, .015, areaH / 2); group.add(mesh);
  }, [areaW, areaH, coverage, showHeatmap, heatmapMetric, heatmapOpacity]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    const group = current.nodes; disposeGroup(group);
    const positions = new Map();
    rus.forEach(ru => {
      const height = positiveDimension(ru.height, 5), enabled = ru.enabled !== false;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, height, 8), new THREE.MeshStandardMaterial({ color: '#94a3b8' }));
      mast.position.set(ru.x, height / 2, ru.y); mast.userData = { id: ru.id, kind: 'ru' }; group.add(mast);
      const node = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.5, 8), new THREE.MeshStandardMaterial({ color: ru.id === selectedId ? '#f59e0b' : enabled ? '#0891b2' : '#94a3b8' }));
      node.position.set(ru.x, height, ru.y); node.userData = { id: ru.id, kind: 'ru' }; group.add(node);
      const title = label(`${cellDisplay(ru.id)}${enabled ? '' : ' OFF'}`, '#0e7490'); title.position.set(ru.x, height + 2, ru.y); title.userData = { id: ru.id, kind: 'ru' }; group.add(title);
      if ((ru.antenna_pattern || 'tr38901') !== 'iso') {
        const azimuth = (Number(ru.azimuth) || 0) * Math.PI / 180;
        const tilt = (Number(ru.tilt) || 0) * Math.PI / 180;
        const direction = new THREE.Vector3(Math.cos(azimuth) * Math.cos(tilt), -Math.sin(tilt), Math.sin(azimuth) * Math.cos(tilt));
        group.add(new THREE.ArrowHelper(direction, node.position, 5, enabled ? '#eab308' : '#94a3b8', 1, .6));
      }
      positions.set(ru.id, node.position);
    });
    ues.forEach(ue => {
      const height = positiveDimension(ue.height, 1.5);
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshStandardMaterial({ color: ue.id === selectedId ? '#f59e0b' : ue.active === false ? '#94a3b8' : '#10b981' }));
      node.position.set(ue.x, height, ue.y); node.userData = { id: ue.id, kind: 'ue' }; group.add(node);
      const title = label(ue.id, '#047857'); title.position.set(ue.x, height + 1.5, ue.y); title.userData = { id: ue.id, kind: 'ue' }; group.add(title);
      const serving = positions.get(ue.servingRuId);
      if (layers.links !== false && serving && ue.active !== false) {
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([node.position, serving]), new THREE.LineDashedMaterial({ color: '#10b981', dashSize: 0.8, gapSize: 0.5 }));
        line.computeLineDistances(); group.add(line);
      }
    });
  }, [rus, ues, selectedId, areaW, areaH, layers.links]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    const group = current.rays; disposeGroup(group);
    multipaths.forEach(path => {
      const points = path.points.map(([x, y, z]) => new THREE.Vector3(x, z, y));
      const color = PATH_STYLES[path.kind]?.color || '#db2777';
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity: .9 }));
      group.add(line);
      points.slice(1, -1).forEach(point => {
        const marker = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), new THREE.MeshBasicMaterial({ color }));
        marker.position.copy(point); group.add(marker);
      });
    });
  }, [multipaths, areaW, areaH]);
  useEffect(() => {
    const current = view.current; if (!current) return;
    const group = current.zoneLayer; disposeGroup(group);
    if (layers.coverage === false) return;
    const footprints = zones.length ? zones : rus.filter(ru => ru.enabled !== false).map(ru => ({
      ruId: ru.id, x: ru.x, y: ru.y, radius: ruCoverageRadius(ru), areaW, areaH, enabled: true,
    }));
    footprints.forEach(zone => {
      const outline = zoneOutline(zone);
      if (!outline.length) return;
      const points = [...outline, outline[0]].map(point => new THREE.Vector3(point.x, .045, point.y));
      const color = zone.enabled ? '#0891b2' : '#94a3b8';
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color, dashSize: .8, gapSize: .5 }));
      line.computeLineDistances(); group.add(line);
      const title = label(`${cellDisplay(zone.ruId)} 射頻範圍`, color); title.position.set(zone.x, .5, zone.y); group.add(title);
    });
  }, [zones, rus, areaW, areaH, layers.coverage]);
  return <div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 8, fontSize: 'var(--type-detail)' }}>
      <button type="button" onClick={() => view.current?.reset()}>重設視角</button>
      <label><input type="checkbox" checked={transparent} onChange={event => setTransparent(event.target.checked)} />透明牆面</label>
      <span>左鍵旋轉 · 滾輪縮放 · 右鍵平移 · 點選 Cell／UE 查看設定</span>
    </div>
    <div style={{ fontSize: 'var(--type-detail)', marginBottom: 6 }}>黃色箭頭：Cell 發射方向。點選 UE 顯示 Sionna 多徑，詳細排名及 Before／After 在畫布下方。</div>
    {error && <div role="alert">{error}</div>}
    {showHeatmap && coverageLoading && <div role="status">Sionna RT 熱力圖計算中…</div>}
    {showHeatmap && coverageError && <div role="alert" style={{ color: 'var(--danger)' }}>{coverageError}</div>}
    {showHeatmap && coverage && <div style={{ fontSize: 'var(--type-detail)', marginBottom: 8 }}>Sionna RT · {heatmapMetric.toUpperCase()} · 高度 {coverage.sample_height_m} m · {coverage.columns} × {coverage.rows} 格 · {coverage.elapsed_ms} ms</div>}
    <div style={{ position: 'relative', overflow: 'hidden' }}>
      <div ref={host} style={{ width: '100%', height: 'min(65vh, 650px)', minHeight: 320, overflow: 'hidden' }} />
      {isActive && hovered && <TopologyNodeTooltip kind={hovered.kind}
        node={(hovered.kind === 'ru' ? rus : ues).find(node => node.id === hovered.id)} ues={ues} />}
    </div>
    <div style={{ fontSize: 'var(--type-detail)', marginTop: 8 }}>3D 預覽使用手繪及已套用的光達牆面；請切回 2D 編輯位置及路線。平面圖與光達圖仍於 2D 顯示。Sionna RT 模式使用相同的牆高及厚度建立無線傳播場景。</div>
  </div>;
}
