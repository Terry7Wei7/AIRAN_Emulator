import { useState } from 'react';
import { wallMaterial } from '../utils/wallMaterials';

export default function EditableWallLayer({ walls, setWalls, areaW, areaH, disabled = false }) {
  const [selected, setSelected] = useState(null);
  const px=x=>x/areaW*1200, py=y=>y/areaH*800;
  const update = (index,end,x,y) => setWalls(previous => previous.map((w,i) => i===index ? {...w,
    [`x${end}`]:Math.round(Math.max(0,Math.min(areaW,x))*1000)/1000,
    [`y${end}`]:Math.round(Math.max(0,Math.min(areaH,y))*1000)/1000} : w));
  return <g aria-label="可編輯牆壁">
    {walls.map((wall,index) => <g key={wall.id || index} onClick={e=>{ if (!disabled) {e.stopPropagation();setSelected(index);} }}
      onMouseDown={e=>{if (!disabled)e.stopPropagation();}}>
      <line x1={px(wall.x1)} y1={py(wall.y1)} x2={px(wall.x2)} y2={py(wall.y2)}
        stroke={!disabled && selected===index ? '#be185d' : wallMaterial(wall).color}
        strokeWidth={wallMaterial(wall).width} strokeLinecap="round" pointerEvents="none">
        <title>牆 {index+1} · {wall.source==='lidar'?'光達辨識 · ':''}{wallMaterial(wall).label}</title>
      </line>
      {!disabled && <line aria-label={`選取牆 ${index+1}`} x1={px(wall.x1)} y1={py(wall.y1)} x2={px(wall.x2)} y2={py(wall.y2)}
        stroke="transparent" strokeWidth="14" style={{cursor:'pointer'}} />}
      {!disabled && selected===index && [1,2].map(end => <circle key={end} role="button" tabIndex={0}
        aria-label={`牆 ${index+1} 端點 ${end}`} cx={px(wall[`x${end}`])} cy={py(wall[`y${end}`])} r="7"
        fill="white" stroke="#be185d" strokeWidth="2" style={{cursor:'move',touchAction:'none'}}
        onPointerDown={e=>{e.stopPropagation();e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);}}
        onPointerMove={e=>{
          if (!e.buttons) return;
          e.stopPropagation();
          const rect=e.currentTarget.ownerSVGElement.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const view = e.currentTarget.ownerSVGElement.viewBox?.baseVal;
          const width = view?.width || 1200, height = view?.height || 800;
          update(index,end,((view?.x || 0)+(e.clientX-rect.left)/rect.width*width)/1200*areaW,
            ((view?.y || 0)+(e.clientY-rect.top)/rect.height*height)/800*areaH);
        }}
        onPointerUp={e=>{e.stopPropagation();e.currentTarget.releasePointerCapture?.(e.pointerId);}}
        onKeyDown={e=>{
          const delta={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];
          if (!delta) return;
          e.preventDefault();e.stopPropagation();update(index,end,wall[`x${end}`]+delta[0],wall[`y${end}`]+delta[1]);
        }} />)}
    </g>)}
  </g>;
}
