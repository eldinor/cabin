import { addToScene, createPhysicsBody, createPhysicsShape, createTransformNode, loadGltf,
  createUtilityLayer, registerUtilityLayer, disposeUtilityLayer, createPositionGizmo, createRotationGizmo,
  attachPositionGizmoToNode, attachRotationGizmoToNode, disposePositionGizmo, disposeRotationGizmo,
  setMeshVisible,
  createGpuPicker, pickAsync, disposePicker,
  PhysicsMotionType, PhysicsShapeType, releasePhysicsShape, removeFromScene, removePhysicsBody,
  setPhysicsBodyShape, setPhysicsShapeMaterial, type EngineContext, type SceneContext, type PhysicsWorld,
  type SceneNode, type Mesh, type PhysicsBody, type PhysicsShape, type FreeCamera } from '@babylonjs/lite';
import { sampleHeight, type TerrainData } from './terrain';
import { readModels, saveModels, type StoredModel, type Triple } from './model-store';
import {isGroundedPine,pineGroundPose} from './pine-grounding';
import {installGizmoPointer} from './gizmo-pointer';

function bounds(root: SceneNode) {
  const min: Triple = [Infinity, Infinity, Infinity], max: Triple = [-Infinity, -Infinity, -Infinity];
  function visit(node: SceneNode) {
    const mesh = node as Partial<Mesh>, m = node.worldMatrix;
    if (mesh.boundMin && mesh.boundMax) for (const x of [mesh.boundMin[0], mesh.boundMax[0]])
      for (const y of [mesh.boundMin[1], mesh.boundMax[1]]) for (const z of [mesh.boundMin[2], mesh.boundMax[2]]) {
        const p = [m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13], m[2]*x+m[6]*y+m[10]*z+m[14]];
        for (let i=0;i<3;i++) { min[i]=Math.min(min[i],p[i]); max[i]=Math.max(max[i],p[i]); }
      }
    node.children.forEach(visit);
  }
  visit(root);
  if (!min.every(Number.isFinite)) throw new Error('This GLB has no mesh geometry.');
  return { min, max };
}
interface PlacedModel { record: StoredModel; root: SceneNode; body?: PhysicsBody; shape?: PhysicsShape; rebuild?:()=>void; dirty?:boolean }

export function createModelEditor(engine: EngineContext, scene: SceneContext, world: PhysicsWorld,
  terrain: TerrainData, camera: FreeCamera, pause: () => void, setPlacementMode: (enabled:boolean)=>void, signal: AbortSignal,
  workspace:{storage:string;exportName:string;layoutRevision?:string;legacyCabinOffset?:Triple;legacyCabinOffsets?:Record<string,Triple>;legacyModelHeights?:Record<string,{from:number;to:number}>}={storage:'cabin-model-placements',exportName:'world-model-placements.json'}) {
  const button = document.getElementById('models-toggle') as HTMLButtonElement;
  const panel = document.createElement('aside'); panel.id='model-editor'; panel.className='model-editor panel'; panel.hidden=true;
  panel.innerHTML = `<div class="eyebrow"><span>MODEL PLACEMENT</span><button id="models-close" aria-label="Close model panel">×</button></div>
    <label class="model-upload">Upload GLB<input id="model-upload" type="file" accept=".glb" multiple></label>
    <label class="model-label">World models<select id="model-list"><option value="">Choose a model</option></select></label>
    <p class="placement-help">Click a model to select. Drag handles to edit.<br>Right-drag: look · WASD: fly · Page Down / Page Up: down/up</p>
    <fieldset id="model-fields" disabled><legend>Transform</legend>
    <div class="model-actions gizmo-tools"><button id="model-move" aria-pressed="true">Move</button><button id="model-rotate" aria-pressed="false">Rotate</button></div>
    <div class="rotation-step-row"><label for="model-rotation-step">R rotation step</label><select id="model-rotation-step" aria-label="Rotation step">${[90,45,30,15,5].map(step=>`<option value="${step}">${step}°</option>`).join('')}<option value="custom">Custom</option></select><input id="model-rotation-custom" type="number" aria-label="Custom rotation step" min="0.01" max="360" step="1" value="10" hidden></div>
    ${(['position','rotation'] as const).map(group => `<div class="model-trs"><span>${group==='position'?'Position · m':'Rotation · degrees'}</span>${['X','Y','Z'].map((axis,i)=>`<label>${axis}<input type="number" aria-label="${group} ${axis}" data-trs="${group}" data-axis="${i}" step="${group==='rotation'?'1':'.01'}"></label>`).join('')}</div>`).join('')}
    <label class="model-label model-uniform-scale">Proportional scale<input id="model-scale" type="number" aria-label="Proportional scale" data-trs="scale" data-axis="0" step=".01" min=".001"></label>
    <button id="model-apply" class="primary">Apply TRS</button>
    <div class="model-actions"><button id="model-ahead">Place ahead</button><button id="model-ground">Snap to ground</button><button id="model-remove">Remove model</button></div></fieldset>
    <div class="model-actions"><button id="models-save">Save placements</button><button id="models-copy">Copy JSON</button><button id="models-export">Export JSON</button></div>
    <p class="model-description">Saved models return on reload. JSON exports transforms; keep the GLBs with it.</p>
    <p id="model-status" role="status">No changes.</p>`;
  document.getElementById('app')!.append(panel);
  panel.addEventListener('pointerdown',pause,{signal});
  const get = <T extends HTMLElement>(id: string) => panel.querySelector<T>(`#${id}`)!;
  const list = get<HTMLSelectElement>('model-list'), fields = get<HTMLFieldSetElement>('model-fields');
  const status = (message: string) => { get('model-status').textContent=message; };
  const models = new Map<string,PlacedModel>(); let busy=false, disposed=false;
  const layer=createUtilityLayer(scene,{rt:scene.surface.scRT}), moveGizmo=createPositionGizmo(engine,layer,{planarEnabled:true}), rotateGizmo=createRotationGizmo(engine,layer);
  let tool:'move'|'rotate'='move';
  const moveParts=[moveGizmo.xGizmo,moveGizmo.yGizmo,moveGizmo.zGizmo,moveGizmo.xPlaneGizmo,moveGizmo.yPlaneGizmo,moveGizmo.zPlaneGizmo].filter(part=>part!==null);
  const rotateParts=[rotateGizmo.xGizmo,rotateGizmo.yGizmo,rotateGizmo.zGizmo];
  const visibility=layer.scene.meshes.map(mesh=>({mesh,visible:mesh.visible!==false,pickable:mesh.pickable!==false,move:moveParts.some(part=>{
    let node:SceneNode|null=mesh;while(node){if(node===part.root)return true;node=node.parent as SceneNode|null;}return false;
  })}));
  let displayedTool='';
  const selected=()=>models.get(list.value);
  const picker=createGpuPicker(scene),canvas=engine.canvas as HTMLCanvasElement;
  let pickBusy=false,gizmoInteraction=false,pointerStart:{x:number;y:number}|undefined;
  canvas.addEventListener('pointerdown',event=>{pointerStart=event.button===0?{x:event.clientX,y:event.clientY}:undefined;gizmoInteraction=false;},{signal,capture:true});
  canvas.addEventListener('pointerup',event=>{
    const start=pointerStart;pointerStart=undefined;
    if(!start||panel.hidden||busy||pickBusy||gizmoInteraction||Math.hypot(event.clientX-start.x,event.clientY-start.y)>4)return;
    const rect=canvas.getBoundingClientRect();pickBusy=true;
    void pickAsync(picker,event.clientX-rect.left,event.clientY-rect.top).then(hit=>{
      if(disposed||panel.hidden||busy)return;
      let node=hit.pickedMesh as SceneNode|null;
      while(node){const model=[...models.values()].find(candidate=>candidate.root===node);
        if(model){if(model.record.id!==list.value&&applyFields()){list.value=model.record.id;refresh();status(`Selected ${model.record.filename}.`);}return;}
        node=node.parent as SceneNode|null;
      }
    }).catch(error=>{if(!disposed)status(`Selection failed: ${String(error)}`);})
      .finally(()=>{pickBusy=false;if(disposed)disposePicker(picker);});
  },{signal});
  const on=(id:string,event:string,fn:EventListener)=>get(id).addEventListener(event,fn,{signal});
  function attachGizmos() {
    if([...moveParts,...rotateParts].some(part=>part.drag.dragging))return;
    const node=!panel.hidden&&!busy?selected()?.root??null:null;
    attachPositionGizmoToNode(moveGizmo,tool==='move'?node:null);
    attachRotationGizmoToNode(rotateGizmo,tool==='rotate'?node:null);
    // Lite detaches pointer behavior without hiding the old handle meshes.
    const displayed=node?tool:'';
    // Lite's GPU picker intentionally includes invisible collider meshes.
    // Disable picking for the other tool as well as hiding its visible handles.
    for(const item of visibility)item.mesh.pickable=item.pickable&&displayed===(item.move?'move':'rotate');
    if(displayed!==displayedTool){for(const item of visibility)setMeshVisible(item.mesh,item.visible&&displayed===(item.move?'move':'rotate'));displayedTool=displayed;}
    if(!node)for(const item of visibility)setMeshVisible(item.mesh,false);
  }
  function close() {gizmoPointer.cancel();panel.hidden=true;button.setAttribute('aria-expanded','false');setPlacementMode(false);attachGizmos();}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();panel.hidden=false;button.setAttribute('aria-expanded','true');setPlacementMode(true);attachGizmos();},{signal});
  on('models-close','click',close);
  for(const value of ['move','rotate'] as const)on(`model-${value}`,'click',()=>{tool=value;get('model-move').setAttribute('aria-pressed',String(tool==='move'));get('model-rotate').setAttribute('aria-pressed',String(tool==='rotate'));attachGizmos();});
  const inputs = [...panel.querySelectorAll<HTMLInputElement>('[data-trs]')];
  function refresh() {
    const model=selected(); fields.disabled=busy||!model;
    inputs.forEach(input=>{ input.value=model?String(model.record[input.dataset.trs as 'position'|'rotation'|'scale'][Number(input.dataset.axis)]):''; });
    get<HTMLButtonElement>('model-remove').disabled=busy||!!model?.rebuild;
    get('model-remove').title=model?.rebuild?'Built-in models can be transformed; removal is available for uploads.':'';
    attachGizmos();
  }
  function syncGizmo(rebuild:boolean) {
    const model=selected();if(!model)return;
    const p=model.root.position,r=model.root.rotation;
    model.record.position=[p.x,p.y,p.z];model.record.rotation=[r.x,r.y,r.z].map(v=>v*180/Math.PI) as Triple;
    model.dirty=true;
    if(rebuild)collision(model);
    refresh();status('Unsaved changes.');
  }
  for(const gizmo of moveParts) {
    gizmo.drag.onDragStart.add(()=>{gizmoInteraction=true;});
    if(!gizmo)continue;gizmo.onPositionChanged.add(()=>syncGizmo(false));gizmo.drag.onDragEnd.add(()=>syncGizmo(true));
  }
  for(const gizmo of rotateParts) {
    gizmo.drag.onDragStart.add(()=>{gizmoInteraction=true;});
    gizmo.onRotationChanged.add(()=>syncGizmo(false));gizmo.drag.onDragEnd.add(()=>syncGizmo(true));
  }
  const gizmoPointer=installGizmoPointer(layer.scene,canvas,[...moveParts,...rotateParts],signal);
  function updateList(id?:string) {
    const previous=id??list.value; list.replaceChildren();
    const names=new Map<string,number>();
    for(const model of models.values()) { const option=document.createElement('option');option.value=model.record.id;
      const n=(names.get(model.record.filename)??0)+1;names.set(model.record.filename,n);
      option.textContent=model.record.filename+(n>1?` (${n})`:'');list.append(option); }
    if(!models.size) { const option=document.createElement('option');option.value='';option.textContent='Upload a model to begin';list.append(option); }
    if(models.has(previous)) list.value=previous;
    refresh();
  }
  function collision(model:PlacedModel) {
    if(model.rebuild){model.rebuild();return;}
    // Bake scale into a mesh shape in a rigid frame, then release the old shape.
    const body=createPhysicsBody(world,model.root,PhysicsMotionType.STATIC);
    let shape:PhysicsShape;
    try { shape=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:model.root,includeChildMeshes:true});
      setPhysicsShapeMaterial(world,shape,.7,0);setPhysicsBodyShape(world,body,shape);
    } catch(error) {removePhysicsBody(world,body);throw error;}
    if(model.body) removePhysicsBody(world,model.body);
    if(model.shape) releasePhysicsShape(world,model.shape);
    model.body=body;model.shape=shape;
  }
  function apply(model:PlacedModel) {
    const r=model.record;model.root.position.set(...r.position);
    model.root.rotation.set(...r.rotation.map(v=>v*Math.PI/180) as Triple);model.root.scaling.set(...r.scale);
    collision(model);refresh();status('Unsaved changes.');
    model.dirty=true;
  }
  function ahead():Triple {
    const dx=camera.target.x-camera.position.x,dz=camera.target.z-camera.position.z,length=Math.hypot(dx,dz)||1;
    const x=camera.position.x+dx/length*5,z=camera.position.z+dz/length*5;
    return [x,sampleHeight(terrain,x,z)+.03,z];
  }
  function ground(model:PlacedModel) {
    if(groundPine(model)){apply(model);return;}
    const box=bounds(model.root),r=model.record;
    r.position[1]+=sampleHeight(terrain,r.position[0],r.position[2])+.03-box.min[1];apply(model);
  }
  function groundPine(model:PlacedModel){
    const r=model.record;if(!isGroundedPine(r.source??r.filename))return false;
    const dimensions=model.root.metadata as {dimensionsMetres?:{width:number;depth:number}}|undefined;
    const box=bounds(model.root),width=dimensions?.dimensionsMetres?dimensions.dimensionsMetres.width*r.scale[0]:box.max[0]-box.min[0],depth=dimensions?.dimensionsMetres?dimensions.dimensionsMetres.depth*r.scale[0]:box.max[2]-box.min[2];
    const pose=pineGroundPose(terrain,r.position[0],r.position[2],r.rotation[1]*Math.PI/180,width,depth);
    model.root.rotationQuaternion.set(pose.rotation.x,pose.rotation.y,pose.rotation.z,pose.rotation.w);
    r.rotation=[model.root.rotation.x,model.root.rotation.y,model.root.rotation.z].map(v=>v*180/Math.PI) as Triple;
    r.position[1]=pose.y;return true;
  }
  async function load(record:StoredModel,isNew=false) {
    const existing=models.get(record.id);
    if(existing?.rebuild){
      // A baked-in model may previously have been uploaded with this same ID.
      // Restore its TRS onto the registered root rather than loading it twice.
      record.source=existing.record.source;record.pivot=existing.record.pivot;delete record.blob;
      if(existing.record.placementRevision&&record.placementRevision!==existing.record.placementRevision){
        record.filename=existing.record.filename;
        record.position=[...existing.record.position];record.rotation=[...existing.record.rotation];record.scale=[...existing.record.scale];record.placementRevision=existing.record.placementRevision;
      }
      const heightFix=workspace.legacyModelHeights?.[record.id];
      // Update the former default (including rounded editor values), while
      // preserving subsequent manual height edits.
      if(heightFix&&Math.abs(record.position[1]-heightFix.from)<.001)record.position[1]=heightFix.to;
      if(record.id==='world-cabin'&&workspace.layoutRevision&&record.layoutRevision!==workspace.layoutRevision&&workspace.legacyCabinOffset){
        const offset=(record.layoutRevision&&workspace.legacyCabinOffsets?.[record.layoutRevision])||workspace.legacyCabinOffset;
        record.position=record.position.map((v,i)=>v+offset[i]) as Triple;record.layoutRevision=workspace.layoutRevision;
      }
      existing.record=record;groundPine(existing);apply(existing);return;
    }
    if(!record.blob)throw new Error(`No GLB is available for ${record.filename}.`);
    record.pivot='bottom-center';
    // Older placements may have independent scales; normalize to the existing X scale.
    record.scale=[record.scale[0],record.scale[0],record.scale[0]];
    const asset=await loadGltf(engine,record.blob);
    if(disposed) return;
    const root=createTransformNode(`placed-model-${record.id}`), pivot=createTransformNode('model-base-pivot');
    pivot.parent=root;root.children.push(pivot);
    function link(node:SceneNode) {node.children.forEach(child=>{child.parent=node;link(child);});}
    asset.entities.forEach(node=>{node.parent=pivot;pivot.children.push(node);link(node);});
    const box=bounds(root);
    pivot.position.set(-(box.min[0]+box.max[0])/2,-box.min[1],-(box.min[2]+box.max[2])/2);
    if(isGroundedPine(record.source??record.filename))root.metadata={dimensionsMetres:{width:box.max[0]-box.min[0],depth:box.max[2]-box.min[2]}};
    if(isNew) { const unit=Math.max(...box.max.map((v,i)=>v-box.min[i]))>50?.01:1;record.scale=[unit,unit,unit]; }
    const model:PlacedModel={record,root};
    try {apply(model);if(isGroundedPine(record.source??record.filename))ground(model);addToScene(scene,root);}
    catch(error) {if(model.body)removePhysicsBody(world,model.body);if(model.shape)releasePhysicsShape(world,model.shape);removeFromScene(scene,root);throw error;}
    models.set(record.id,model);updateList(record.id);
  }
  async function task(work:()=>Promise<void>) {
    if(busy)return;busy=true;panel.setAttribute('aria-busy','true');
    fields.disabled=true;list.disabled=true;
    panel.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);
    get<HTMLInputElement>('model-upload').disabled=true;
    try {await work();}catch(error){status(error instanceof Error?error.message:String(error));}
    finally {busy=false;panel.removeAttribute('aria-busy');list.disabled=false;panel.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);get<HTMLInputElement>('model-upload').disabled=false;refresh();}
  }
  on('model-upload','change',()=>void task(async()=>{
    pause();const input=get<HTMLInputElement>('model-upload'),files=[...input.files??[]];
    for(const file of files) {
      if(!file.name.toLowerCase().endsWith('.glb'))throw new Error('Choose a .glb file.');
      status(`Loading ${file.name}…`);
      await load({id:crypto.randomUUID(),filename:file.name,blob:file,position:ahead(),rotation:[0,0,0],scale:[1,1,1]},true);
    }
    input.value='';status('Model placed. Adjust its transform, then save placements.');
  }));
  let previousSelection='';
  list.addEventListener('focus',()=>{previousSelection=list.value;},{signal});
  on('model-list','change',()=>{const next=list.value;if(models.has(previousSelection)){list.value=previousSelection;if(!applyFields()){refresh();return;}}list.value=next;previousSelection=next;refresh();});
  function applyFields() {
    const model=selected();if(!model)return true;
    for(const input of inputs) if(!Number.isFinite(input.valueAsNumber)||(input.dataset.trs==='scale'&&input.valueAsNumber<.001)){status('Enter finite values and scales of at least 0.001.');return false;}
    const changed=inputs.some(input=>model.record[input.dataset.trs as 'position'|'rotation'|'scale'][Number(input.dataset.axis)]!==input.valueAsNumber);
    if(!changed)return true;
    const previous={...model.record,position:[...model.record.position] as Triple,rotation:[...model.record.rotation] as Triple,scale:[...model.record.scale] as Triple};
    inputs.forEach(input=>{if(input.dataset.trs==='scale')model.record.scale=[input.valueAsNumber,input.valueAsNumber,input.valueAsNumber];
      else model.record[input.dataset.trs as 'position'|'rotation'][Number(input.dataset.axis)]=input.valueAsNumber;});
    try{apply(model);return true;}catch(error){model.record=previous;apply(model);status(String(error));return false;}
  }
  inputs.forEach(input=>input.addEventListener('input',()=>status('Transform edited. Apply TRS or save placements.'),{signal}));
  on('model-apply','click',()=>{applyFields();});
  on('model-rotation-step','change',()=>{
    const custom=get<HTMLSelectElement>('model-rotation-step').value==='custom';
    get('model-rotation-custom').hidden=!custom;get('model-rotation-step').parentElement!.classList.toggle('custom-step',custom);
  });
  window.addEventListener('keydown',event=>{
    if(event.code!=='KeyR'||event.repeat||panel.hidden||busy||disposed
      ||(event.target instanceof Element&&event.target.closest('input, select, textarea'))
      ||[...moveParts,...rotateParts].some(part=>part.drag.dragging))return;
    const model=selected();if(!model)return;event.preventDefault();
    const choice=get<HTMLSelectElement>('model-rotation-step').value;
    const step=choice==='custom'?get<HTMLInputElement>('model-rotation-custom').valueAsNumber:Number(choice);
    if(!Number.isFinite(step)||step<=0||step>360){status('Set a rotation step greater than 0 and no more than 360 degrees.');return;}
    if(!applyFields())return;
    const previous=[...model.record.rotation] as Triple;
    model.record.rotation[1]=((model.record.rotation[1]+step)%360+360)%360;
    try{apply(model);}catch(error){model.record.rotation=previous;apply(model);status(String(error));}
  },{signal});
  on('model-ahead','click',()=>{const model=selected();if(model){model.record.position=ahead();apply(model);ground(model);}});
  on('model-ground','click',()=>{const model=selected();if(model)ground(model);});
  on('model-remove','click',()=>{const model=selected();if(!model||model.rebuild)return;if(model.body)removePhysicsBody(world,model.body);if(model.shape)releasePhysicsShape(world,model.shape);removeFromScene(scene,model.root);models.delete(model.record.id);updateList();status('Model removed. Save placements to keep this change.');});
  on('models-save','click',()=>{if(applyFields())void task(async()=>{const records=[...models.values()].filter(m=>!m.rebuild||m.dirty).map(m=>m.record);await saveModels(records,workspace.storage);status(`Saved ${records.length} model${records.length===1?'':'s'}.`);});});
  function placementJSON(){const placements=[...models.values()].map(({record:{blob,...parameters}})=>parameters);
    return JSON.stringify({version:1,units:'metres',rotationUnits:'degrees',placements},null,2);}
  on('models-copy','click',()=>{
    if(!applyFields())return;const text=placementJSON();
    void (navigator.clipboard?.writeText(text)??Promise.reject()).then(()=>status('Placement JSON copied.')).catch(()=>{
      const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';panel.append(area);area.select();
      try{status(document.execCommand('copy')?'Placement JSON copied.':'Use Export JSON to save placements.');}
      catch{status('Use Export JSON to save placements.');}finally{area.remove();}
    });
  });
  on('models-export','click',()=>{
    if(!applyFields())return;
    const url=URL.createObjectURL(new Blob([placementJSON()],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download=workspace.exportName;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    status('Placement parameters exported.');
  });
  function dispose() {if(disposed)return;disposed=true;gizmoPointer.cancel();if(!pickBusy)disposePicker(picker);disposePositionGizmo(moveGizmo,layer);disposeRotationGizmo(rotateGizmo,layer);disposeUtilityLayer(layer);panel.remove();}
  signal.addEventListener('abort',dispose,{once:true});
  return { close,dispose,registerGizmos:()=>registerUtilityLayer(layer),
    registerBuiltin(id:string,filename:string,source:string,root:SceneNode,rebuild:()=>void,pivot:'source'|'bottom-center'='source'){
      const p=root.position,r=root.rotation,s=root.scaling;
      const revision=(root.metadata as {placementRevision?:string}|undefined)?.placementRevision;
      models.set(id,{root,rebuild,record:{id,filename,source,pivot,layoutRevision:workspace.layoutRevision,...revision?{placementRevision:revision}:{},position:[p.x,p.y,p.z],rotation:[r.x,r.y,r.z].map(v=>v*180/Math.PI) as Triple,scale:[s.x,s.y,s.z]}});updateList();
    },
    async restore() {await task(async()=>{const records=await readModels(workspace.storage);let restored=0;for(const record of records) {
      // Built-in models removed from this scene may still have saved TRS records.
      if(record.source&&!record.blob&&!models.has(record.id))continue;
      try{await load(record);restored++;}catch(error){status(`Could not restore ${record.filename}: ${String(error)}`);return;}}
      status(restored?`Restored ${restored} saved models.`:'Choose a world model or upload a GLB.');});button.disabled=false;} };
}
