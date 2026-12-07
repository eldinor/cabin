import {createBoxData,createCylinderData,createMeshFromData,createTexture2DFromPixels,releaseTexture,
  type EngineContext} from '@babylonjs/lite';

// Lab-only diagnostic atlas. It is deliberately outside the reusable looting module.
// Boxes use six face tiles; cylinders share the last row as an unwrapped label.
const TILE=256,WIDTH=TILE*4,HEIGHT=TILE*3;
const defaultFaces=[
  {name:'FRONT',axis:'+Z',color:'#e5b64c'},
  {name:'BACK',axis:'-Z',color:'#63a9dc'},
  {name:'RIGHT',axis:'+X',color:'#dc7968'},
  {name:'LEFT',axis:'-X',color:'#b994d4'},
  {name:'TOP',axis:'+Y',color:'#83be80'},
  {name:'BASE',axis:'-Y',color:'#a2afbb'},
] as const;

export function createLootTestTextures(engine:EngineContext,frontAxis:'z'|'x'='z'){
  // Physical face order is +Z, -Z, +X, -X, +Y, -Y. For long Z-shaped
  // items, +X is the broad front; labels and local-axis annotations must agree.
  const faces=frontAxis==='z'?defaultFaces:[
    {...defaultFaces[3],axis:'+Z'}, {...defaultFaces[2],axis:'-Z'},
    {...defaultFaces[0],axis:'+X'}, {...defaultFaces[1],axis:'-X'},
    defaultFaces[4],defaultFaces[5],
  ];
  const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=HEIGHT;
  const ctx=canvas.getContext('2d')!;
  function label(x:number,y:number,width:number,name:string,axis:string,color:string){
    ctx.save();ctx.beginPath();ctx.rect(x,y,width,TILE);ctx.clip();
    ctx.fillStyle=color;ctx.fillRect(x,y,width,TILE);
    ctx.strokeStyle='#15243222';ctx.lineWidth=2;
    for(let i=0;i<=TILE;i+=32){ctx.beginPath();ctx.moveTo(x+i,y);ctx.lineTo(x+i,y+TILE);ctx.stroke();
      ctx.beginPath();ctx.moveTo(x,y+i);ctx.lineTo(x+width,y+i);ctx.stroke();}
    ctx.strokeStyle='#152432';ctx.lineWidth=8;ctx.strokeRect(x+8,y+8,width-16,TILE-16);
    const center=x+width/2;
    ctx.fillStyle='#152432';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 36px Arial';
    ctx.fillText(name,center,y+126);ctx.font='bold 25px Arial';ctx.fillText(axis,center,y+166);
    // Up arrow and a single corner dot reveal inverted or mirrored UVs.
    ctx.fillRect(center-5,y+47,10,34);ctx.beginPath();ctx.moveTo(center,y+31);ctx.lineTo(center-17,y+52);ctx.lineTo(center+17,y+52);ctx.fill();
    ctx.fillStyle='#fff6df';ctx.beginPath();ctx.arc(x+30,y+TILE-30,9,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  ctx.fillStyle='#263744';ctx.fillRect(0,0,WIDTH,HEIGHT);
  faces.forEach((face,i)=>label(i%4*TILE,Math.floor(i/4)*TILE,TILE,face.name,face.axis,face.color));
  // Reverse Lite's side U for readable outward labels in its left-handed view:
  // local +Z then maps to atlas U=.25, and -Z to U=.75.
  const stripY=TILE*2;
  for(const [u,face] of [[.25,faces[0]],[.5,faces[3]],[.75,faces[1]]] as const)
    label((u-.125)*WIDTH,stripY,TILE,face.name,face.axis,face.color);
  label(-TILE/2,stripY,TILE,faces[2].name,faces[2].axis,faces[2].color);
  label(WIDTH-TILE/2,stripY,TILE,faces[2].name,faces[2].axis,faces[2].color);
  const texture=createTexture2DFromPixels(engine,new Uint8Array(ctx.getImageData(0,0,WIDTH,HEIGHT).data),WIDTH,HEIGHT,
    {srgb:true,minFilter:'linear',magFilter:'linear'});
  function tileUv(uvs:Float32Array,vertex:number,tile:number,u:number,v:number){
    // Half-texel gutter avoids reading the neighboring tile at its boundary.
    uvs[vertex*2]=(tile%4*TILE+1+u*(TILE-2))/WIDTH;
    uvs[vertex*2+1]=(Math.floor(tile/4)*TILE+1+v*(TILE-2))/HEIGHT;
  }
  return {
    texture,
    mesh(shape:'box'|'cylinder',size:readonly [number,number,number]){
      const [width,height,depth]=size;
      const data=shape==='box'?createBoxData({width,height,depth}):createCylinderData({diameter:width,height,tessellation:20});
      for(let vertex=0;vertex<data.positions.length/3;vertex++){
        const u=data.uvs[vertex*2],v=data.uvs[vertex*2+1];
        if(shape==='box'){
          const face=Math.floor(vertex/4),x=data.positions[vertex*3]/width,y=data.positions[vertex*3+1]/height,z=data.positions[vertex*3+2]/depth;
          // Keep every side's text upright rather than inheriting primitive UV rotations.
          const faceU=[.5-x,.5+x,.5+z,.5-z,.5+x,.5-x][face];
          const faceV=face<4?.5-y:.5-z;
          tileUv(data.uvs,vertex,face,faceU,faceV);
        }else if(Math.abs(data.normals[vertex*3+1])>.5){
          const top=data.normals[vertex*3+1]>0;tileUv(data.uvs,vertex,top?4:5,top?u:1-u,1-v);
        }else {data.uvs[vertex*2]=1-u;data.uvs[vertex*2+1]=(stripY+1+(1-v)*(TILE-2))/HEIGHT;}
      }
      return createMeshFromData(engine,'loot-face-test',data.positions,data.normals,data.indices,data.uvs);
    },
    dispose(){releaseTexture(texture);},
  };
}
