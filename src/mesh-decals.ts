import {addToScene,createMeshFromData,createPbrMaterial,createTexture2DFromPixels,loadTexture2D,
  invertMat4,removeFromScene,disposeMeshGpu,pickWithRayPrecise,type SceneNode,type Mesh,type EngineContext,type SceneContext,type MaterialPlugin} from '@babylonjs/lite';
import {sampleHeight,smoothstep,type TerrainData} from './terrain';
import {PARALLAX_WGSL} from './parallax';
import type {DoorPlane} from './door-interaction';
import {FENCE_GATE_X,FENCE_YARD} from './fence';
import type {GrassExclusion} from './grass-placement';
import {ENTRANCE_DETAILS_ENABLED,entranceDetailLayout} from './entrance-detail-layout';
import {installationTextureUrl} from './installation-assets';

// Keep the facade projection code available for a later weathering pass.
const CABIN_WEATHERING_ENABLED=false;

async function pixels(url:string){
  const img=new Image();img.src=installationTextureUrl(url);await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(img,0,0);
  return {width:img.width,height:img.height,data:ctx.getImageData(0,0,img.width,img.height).data};
}
async function material(engine:EngineContext,kind:'soil'|'weather'){
  const base=`${import.meta.env.BASE_URL}decals/`;
  const files=kind==='soil'?{color:'Ground103_2K-PNG/Ground103_2K-PNG_Color.png',normal:'Ground103_2K-PNG/Ground103_2K-PNG_NormalGL.png',
    rough:'Ground103_2K-PNG/Ground103_2K-PNG_Roughness.png',ao:'Ground103_2K-PNG/Ground103_2K-PNG_AmbientOcclusion.png',height:'Ground103_2K-PNG/Ground103_2K-PNG_Displacement.png',opacity:undefined}:
    {color:'decals_0008_2k_T80tFS/decals_0008_color_2k.jpg',normal:'decals_0008_2k_T80tFS/decals_0008_normal_opengl_2k.png',
      rough:'decals_0008_2k_T80tFS/decals_0008_roughness_2k.jpg',ao:'decals_0008_2k_T80tFS/decals_0008_ao_2k.jpg',height:'decals_0008_2k_T80tFS/decals_0008_height_2k.png',opacity:'decals_0008_2k_T80tFS/decals_0008_opacity_2k.jpg'};
  const options={mipMaps:true,invertY:false,addressModeU:'clamp-to-edge' as const,addressModeV:'clamp-to-edge' as const};
  const [color,rough,ao,opacity,normal,height]=await Promise.all([pixels(base+files.color),pixels(base+files.rough),pixels(base+files.ao),files.opacity?pixels(base+files.opacity):null,
    loadTexture2D(engine,installationTextureUrl(base+files.normal),options),loadTexture2D(engine,installationTextureUrl(base+files.height),options)]);
  const rgba=new Uint8Array(color.data),orm=new Uint8Array(rgba.length);
  for(let y=0;y<color.height;y++)for(let x=0;x<color.width;x++){
    const i=(y*color.width+x)*4,nx=x/(color.width-1)*2-1,ny=y/(color.height-1)*2-1;
    const variation=.04*Math.sin(nx*17+ny*8)+.04*Math.cos(ny*21-nx*11);
    const edge=1-smoothstep(.62,.96,Math.hypot(nx,ny)+variation);
    rgba[i+3]=Math.round((opacity?opacity.data[i]:255)*edge);
    orm.set([ao.data[i],rough.data[i],0,255],i);
  }
  const colorTexture=createTexture2DFromPixels(engine,rgba,color.width,color.height,{...options,srgb:true});
  const ormTexture=createTexture2DFromPixels(engine,orm,color.width,color.height,options);
  const relief=kind==='soil'?.015:.001;
  const plugin:MaterialPlugin={name:`MeshDecalRelief_${kind}`,
    getSamplers:()=>[{texture:'decalHeight',sampler:'decalHeightSampler'}],
    bindTextures:out=>{out.push({texture:height});},getActiveTextures:out=>{out.push(height);},
    getCustomCode:stage=>stage==='fragment'?{
      CUSTOM_FRAGMENT_DEFINITIONS:PARALLAX_WGSL,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        let decalDx=dpdx(input.uv); let decalDy=dpdy(input.uv);
        let decalView=normalize(transpose(TBN)*normalize(scene.vEyePosition.xyz-input.worldPos));
        let decalUV=parallaxUV(decalHeight,decalHeightSampler,input.uv,decalView,${relief}*smoothstep(0.08,0.25,decalView.z),vec2<f32>(0.0,1.0),decalDx,decalDy);
        baseColor=textureSampleGrad(baseColorTexture,baseColorSampler,decalUV,decalDx,decalDy).rgb;
        let decalOrm=textureSampleGrad(ormTexture,ormSampler,decalUV,decalDx,decalDy).rgb;
        roughness=max(decalOrm.g,0.6);occlusion=mix(1.0,decalOrm.r,0.5);
        let decalN=textureSampleGrad(normalTexture,normalSampler_,decalUV,decalDx,decalDy).rgb*2.0-1.0;
        N=normalize(TBN*normalize(vec3<f32>(decalN.xy*${kind==='soil'?.65:.35},decalN.z)));
      `}:null};
  return createPbrMaterial({baseColorTexture:colorTexture,normalTexture:normal,ormTexture,metallicFactor:0,roughnessFactor:1,
    alphaBlend:true,alpha:kind==='soil'?.9:.55,reflectance:.025,normalTextureScale:kind==='soil'?.65:.35,enableSpecularAA:true,plugins:[plugin]});
}

export async function addInstallationDecals(engine:EngineContext,scene:SceneContext,terrain:TerrainData,cabin:SceneNode,doorPlane:()=>DoorPlane,well?:SceneNode){
  const [soil,weather]=await Promise.all([material(engine,'soil'),CABIN_WEATHERING_ENABLED?material(engine,'weather'):Promise.resolve(null)]);
  const decals:Mesh[]=[];
  const exclusions:GrassExclusion[]=[];
  const soilPatches:Array<{x:number;z:number;width:number;depth:number;angle:number}>=[];
  function groundPatch(x:number,z:number,width:number,depth:number,angle:number){
    soilPatches.push({x,z,width,depth,angle});
    const grid=20,positions=new Float32Array((grid+1)**2*3),normals=new Float32Array(positions.length),uvs=new Float32Array((grid+1)**2*2),tangents=new Float32Array((grid+1)**2*4),indices:number[]=[];
    for(let row=0;row<=grid;row++)for(let col=0;col<=grid;col++){
      const i=row*(grid+1)+col,u=col/grid,v=row/grid,lx=(u-.5)*width,lz=(.5-v)*depth;
      const wx=x+lx*Math.cos(angle)-lz*Math.sin(angle),wz=z+lx*Math.sin(angle)+lz*Math.cos(angle);
      positions.set([wx,sampleHeight(terrain,wx,wz)+.012,wz],i*3);uvs.set([u,v],i*2);
      const nx=sampleHeight(terrain,wx-.1,wz)-sampleHeight(terrain,wx+.1,wz),nz=sampleHeight(terrain,wx,wz-.1)-sampleHeight(terrain,wx,wz+.1),length=Math.hypot(nx,.2,nz);
      normals.set([nx/length,.2/length,nz/length],i*3);
      tangents.set([Math.cos(angle),0,Math.sin(angle),1],i*4);
      if(row<grid&&col<grid){const a=i,b=i+grid+1;indices.push(a,b,a+1,a+1,b,b+1);}
    }
    const mesh=createMeshFromData(engine,'soil-mesh-decal',positions,normals,new Uint32Array(indices),uvs,undefined,tangents);
    mesh.material=soil;mesh.pickable=false;addToScene(scene,mesh);decals.push(mesh);
  }
  function wallPatch(door:DoorPlane,rightOffset:number,heightOffset:number,width:number,height:number){
    if(!weather)return;
    const grid=18,positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[],vertices:Array<number|null>=[];
    const inverse=invertMat4(cabin.worldMatrix)!;
    const outward={x:-door.normal.x,y:-door.normal.y,z:-door.normal.z};
    const center={x:door.center.x+door.right.x*rightOffset+door.up.x*(heightOffset-door.halfHeight),
      y:door.center.y+door.right.y*rightOffset+door.up.y*(heightOffset-door.halfHeight),
      z:door.center.z+door.right.z*rightOffset+door.up.z*(heightOffset-door.halfHeight)};
    const isCabin=(mesh:Mesh)=>{let node:SceneNode|null=mesh;while(node){if(node===cabin)return true;node=node.parent as SceneNode|null;}return false;};
    for(let row=0;row<=grid;row++)for(let col=0;col<=grid;col++){
      const u=(col/grid-.5)*width,v=(.5-row/grid)*height;
      const point=[center.x-door.right.x*u+door.up.x*v,center.y-door.right.y*u+door.up.y*v,center.z-door.right.z*u+door.up.z*v];
      const hit=pickWithRayPrecise(scene,{origin:[point[0]+outward.x*.7,point[1]+outward.y*.7,point[2]+outward.z*.7],
        direction:[-outward.x,-outward.y,-outward.z],length:1.4},{predicate:mesh=>isCabin(mesh)&&mesh.pickable!==false});
      if(!hit.hit||!hit.pickedPoint){vertices.push(null);continue;}
      const p=hit.pickedPoint.map((v,i)=>v+[outward.x,outward.y,outward.z][i]*.004);
      vertices.push(positions.length/3);positions.push(inverse[0]*p[0]+inverse[4]*p[1]+inverse[8]*p[2]+inverse[12],
        inverse[1]*p[0]+inverse[5]*p[1]+inverse[9]*p[2]+inverse[13],inverse[2]*p[0]+inverse[6]*p[1]+inverse[10]*p[2]+inverse[14]);
      const n=[inverse[0]*outward.x+inverse[4]*outward.y+inverse[8]*outward.z,inverse[1]*outward.x+inverse[5]*outward.y+inverse[9]*outward.z,
        inverse[2]*outward.x+inverse[6]*outward.y+inverse[10]*outward.z],length=Math.hypot(...n);normals.push(...n.map(v=>v/length));uvs.push(col/grid,row/grid);
    }
    for(let row=0;row<grid;row++)for(let col=0;col<grid;col++){
      const a=vertices[row*(grid+1)+col],b=vertices[(row+1)*(grid+1)+col],c=vertices[row*(grid+1)+col+1],d=vertices[(row+1)*(grid+1)+col+1];
      if(a!==null&&b!==null&&c!==null)indices.push(a,b,c);if(c!==null&&b!==null&&d!==null)indices.push(c,b,d);
    }
    if(!indices.length)return;
    const tangent=[-inverse[0]*door.right.x-inverse[4]*door.right.y-inverse[8]*door.right.z,
      -inverse[1]*door.right.x-inverse[5]*door.right.y-inverse[9]*door.right.z,-inverse[2]*door.right.x-inverse[6]*door.right.y-inverse[10]*door.right.z];
    const length=Math.hypot(...tangent),tangents=new Float32Array(positions.length/3*4);
    for(let i=0;i<positions.length/3;i++)tangents.set([...tangent.map(v=>v/length),-1],i*4);
    const mesh=createMeshFromData(engine,'weathering-mesh-decal',new Float32Array(positions),new Float32Array(normals),new Uint32Array(indices),new Float32Array(uvs),undefined,tangents);
    // Parent for rendering, without including decorative triangles in the cabin's collision hierarchy.
    mesh.parent=cabin;mesh.material=weather;mesh.pickable=false;addToScene(scene,mesh);decals.push(mesh);
  }
  function refresh(){
    for(const mesh of decals){removeFromScene(scene,mesh);disposeMeshGpu(mesh);}decals.length=0;
    exclusions.length=0;
    soilPatches.length=0;
    const door=doorPlane(),outward={x:-door.normal.x,z:-door.normal.z};
    const angle=Math.atan2(-outward.x,outward.z);
    groundPatch(door.center.x+outward.x*5.7,door.center.z+outward.z*5.7,1.5,4.4,angle+.06);
    groundPatch(door.center.x+outward.x*3.0,door.center.z+outward.z*3.0,1.7,3.2,angle-.09);
    if(ENTRANCE_DETAILS_ENABLED)for(const p of entranceDetailLayout(door).patches)groundPatch(p.x,p.z,p.width,p.depth,p.angle);
    // Continue the existing worn approach to the fixed entrance in the fence.
    // Overlap short stamps instead of stretching one texture across the yard.
    const start={x:door.center.x+outward.x*5.7,z:door.center.z+outward.z*5.7};
    const dx=FENCE_GATE_X-start.x,dz=FENCE_YARD.maxZ-start.z,distance=Math.hypot(dx,dz);
    const length=Math.max(0,distance-1.3),count=Math.ceil(length/2);
    for(let i=1;i<=count;i++){
      const along=length*i/count,direction=Math.atan2(-dx,dz);
      groundPatch(start.x+dx/distance*along,start.z+dz/distance*along,1.5+(i%2)*.12,3.6,direction+(i%2?.035:-.035));
    }
    if(well){
      const wm=well.worldMatrix,wx=wm[12],wz=wm[14];
      groundPatch(wx,wz,3.8,3.4,.22);
      groundPatch(wx-.8,wz-.5,2.7,2.3,-.4);
      groundPatch(wx+.9,wz+.55,2.3,2.7,.6);
    }
    if(well&&distance>.01){
      const wm=well.worldMatrix,wx=wm[12],wz=wm[14];
      // Branch before the closest point to the well, bending gently out of the
      // main approach. Leave a little space at the well rather than crossing it.
      const t=Math.max(0,Math.min(1,((wx-start.x)*dx+(wz-start.z)*dz)/distance**2-2/distance));
      const a={x:start.x+dx*t,z:start.z+dz*t},gap=Math.hypot(wx-a.x,wz-a.z);
      if(gap>1.3){
        const b={x:wx-(wx-a.x)/gap*1.25,z:wz-(wz-a.z)/gap*1.25};
        const control={x:a.x+dx/distance*.9,z:a.z+dz/distance*.9};
        const point=(u:number)=>({x:(1-u)**2*a.x+2*(1-u)*u*control.x+u*u*b.x,
          z:(1-u)**2*a.z+2*(1-u)*u*control.z+u*u*b.z});
        const stamps=Math.max(2,Math.ceil(gap/1.2));
        for(let i=0;i<stamps;i++){
          const u=(i+.5)/stamps,p=point(u),tangent={x:2*(1-u)*(control.x-a.x)+2*u*(b.x-control.x),
            z:2*(1-u)*(control.z-a.z)+2*u*(b.z-control.z)};
          groundPatch(p.x,p.z,1.4+(i%2)*.1,2.4,Math.atan2(-tangent.x,tangent.z)+(i%2?.025:-.025));
        }
        const samples=Math.ceil(gap/.35);
        for(let i=0;i<=samples;i++){const p=point(i/samples),halfWidth=.6;
          exclusions.push({minX:p.x-halfWidth,maxX:p.x+halfWidth,minZ:p.z-halfWidth,maxZ:p.z+halfWidth});}
      }
    }
    if(CABIN_WEATHERING_ENABLED){
      wallPatch(door,2.0,1.25,1.5,1.5);
      wallPatch(door,3.6,.7,1.3,1.1);
    }
  }
  refresh();return {refresh,get meshes(){return decals;},get exclusions(){return exclusions;},soilCoverage(x:number,z:number){
    let coverage=0;
    for(const p of soilPatches){const dx=x-p.x,dz=z-p.z,c=Math.cos(p.angle),s=Math.sin(p.angle),nx=(dx*c+dz*s)*2/p.width,ny=-(-dx*s+dz*c)*2/p.depth;
      const variation=.04*Math.sin(nx*17+ny*8)+.04*Math.cos(ny*21-nx*11);
      coverage=Math.max(coverage,1-smoothstep(.62,.96,Math.hypot(nx,ny)+variation));
    }return coverage;
  }};
}
