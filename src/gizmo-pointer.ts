import {createPickingRay,getViewProjectionMatrix,pickMeshesWithRayPrecise,resolveCameraViewport,
  type Mesh,type PointerDrag,type Ray,type SceneContext,type Vec3} from '@babylonjs/lite';

// Lite 1.33 exposes drag events, but its native dispatcher queues GPU readbacks.
// Keep the authored gizmo geometry/events; replace only that pointer dispatcher.
type Part={drag:PointerDrag;_disposePointer:()=>void};
type Drag=PointerDrag&{_colliders:Mesh[]};
export function installGizmoPointer(scene:SceneContext,canvas:HTMLCanvasElement,parts:unknown[],signal:AbortSignal){
  const drags=parts.map(value=>{const part=value as Part;part._disposePointer();part._disposePointer=()=>{};return part.drag as Drag;});
  let hovered:Drag|null=null,active:{drag:Drag;pointerId:number;normal:Vec3;point:Vec3;start:Vec3;last:Vec3}|null=null;
  const dot=(a:Vec3,b:Vec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const subtract=(a:Vec3,b:Vec3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
  function normalized(v:Vec3){const length=Math.hypot(v.x,v.y,v.z)||1;return {x:v.x/length,y:v.y/length,z:v.z/length};}
  function rayFor(event:PointerEvent){
    const camera=scene.camera;if(!camera)return null;const rect=canvas.getBoundingClientRect();
    const viewport=resolveCameraViewport(camera,canvas.width,canvas.height);
    if(!rect.width||!rect.height||!viewport.width||!viewport.height)return null;
    return createPickingRay((event.clientX-rect.left)*canvas.width/rect.width-viewport.x,
      (event.clientY-rect.top)*canvas.height/rect.height-viewport.y,
      getViewProjectionMatrix(camera,viewport.width/viewport.height),viewport.width,viewport.height);
  }
  function intersect(ray:Ray,point:Vec3,normal:Vec3){
    const origin={x:ray.origin[0],y:ray.origin[1],z:ray.origin[2]},direction={x:ray.direction[0],y:ray.direction[1],z:ray.direction[2]};
    const denominator=dot(direction,normal);if(Math.abs(denominator)<1e-7)return null;
    const distance=dot(subtract(point,origin),normal)/denominator;if(distance<0)return null;
    return {x:origin.x+direction.x*distance,y:origin.y+direction.y*distance,z:origin.z+direction.z*distance};
  }
  function pick(ray:Ray){
    const enabled=drags.filter(d=>d.enabled),meshes=enabled.flatMap(d=>d._colliders);
    const info=pickMeshesWithRayPrecise(meshes,ray),drag=info.hit?enabled.find(d=>d._colliders.includes(info.pickedMesh as Mesh)):undefined;
    return {info,drag};
  }
  function hover(next:Drag|null){if(hovered===next)return;
    if(hovered){hovered.hovering=false;hovered.onHoverEnd.notify();}hovered=next;
    if(next){next.hovering=true;next.onHoverStart.notify();}}
  const options={capture:true,signal};
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0||active)return;const ray=rayFor(event);if(!ray)return;
    const {info,drag}=pick(ray);if(!drag||!info.pickedPoint)return;
    const hit={x:info.pickedPoint[0],y:info.pickedPoint[1],z:info.pickedPoint[2]},axis=drag.options.dragAxis;
    let normal=drag.options.dragPlaneNormal;
    if(!normal){const p=scene.camera!.worldMatrix,view={x:p[12]-hit.x,y:p[13]-hit.y,z:p[14]-hit.z};
      const along=axis?dot(view,axis):0;normal=axis?{x:view.x-axis.x*along,y:view.y-axis.y*along,z:view.z-axis.z*along}:view;}
    normal=normalized(normal);const point=drag.options.getPlanePoint?.()??hit,start=intersect(ray,point,normal);if(!start)return;
    hover(null);active={drag,pointerId:event.pointerId,normal,point,start,last:start};drag.dragging=true;
    canvas.setPointerCapture(event.pointerId);event.preventDefault();event.stopImmediatePropagation();
    drag.onDragStart.notify({dragPlanePoint:start,dragPlaneNormal:normal,pickInfo:info,pointerId:event.pointerId,pointerEvent:event});
  },options);
  canvas.addEventListener('pointermove',event=>{
    const ray=rayFor(event);if(!ray)return;
    if(!active){hover(pick(ray).drag??null);return;}
    if(event.pointerId!==active.pointerId)return;const {drag,normal,point,start,last}=active,hit=intersect(ray,point,normal);if(!hit)return;
    let delta=subtract(hit,last);const total=subtract(hit,start),axis=drag.options.dragAxis;
    const distance=axis?dot(total,axis):Math.hypot(delta.x,delta.y,delta.z);
    if(axis){const amount=dot(delta,axis);delta={x:axis.x*amount,y:axis.y*amount,z:axis.z*amount};}
    active.last=hit;event.preventDefault();event.stopImmediatePropagation();
    drag.onDrag.notify({delta,dragPlanePoint:hit,dragDistance:distance,dragPlaneNormal:normal,pointerId:event.pointerId});
  },options);
  function end(event:PointerEvent|null){if(!active||event&&event.pointerId!==active.pointerId)return;
    const previous=active;active=null;previous.drag.dragging=false;
    if(canvas.hasPointerCapture(previous.pointerId))canvas.releasePointerCapture(previous.pointerId);
    previous.drag.onDragEnd.notify({dragPlanePoint:previous.last,pointerId:previous.pointerId,pointerEvent:event});
    event?.stopImmediatePropagation();}
  canvas.addEventListener('pointerup',end,options);canvas.addEventListener('pointercancel',end,options);
  canvas.addEventListener('lostpointercapture',end,options);
  canvas.addEventListener('pointerleave',()=>{if(!active)hover(null);},options);
  window.addEventListener('blur',()=>{end(null);hover(null);},{signal});
  return {cancel:()=>{end(null);hover(null);}};
}
