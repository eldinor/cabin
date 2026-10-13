import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const source = fs.readFileSync(new URL('../public/glb/wood_fence.glb', import.meta.url));
const jsonLength = source.readUInt32LE(12);
const original = JSON.parse(source.subarray(20, 20 + jsonLength).toString());
const originalBin = source.subarray(28 + jsonLength);
const directory = fileURLToPath(new URL('../public/fence/', import.meta.url));
fs.mkdirSync(directory, { recursive: true });
const prototypes = ['style1_8set', 'style1_5set', 'style1_linker', 'style1_door_left'];
const selected = new Set([0, 1, 2]);
function visit(i) { selected.add(i); for (const child of original.nodes[i].children || []) visit(child); }
prototypes.forEach(name => visit(original.nodes.findIndex(node => node.name === name)));
const nodeIds = [...selected], nodeMap = new Map(nodeIds.map((id, i) => [id, i]));
const meshIds = [...new Set(nodeIds.flatMap(id => original.nodes[id].mesh === undefined ? [] : [original.nodes[id].mesh]))];
const meshMap = new Map(meshIds.map((id, i) => [id, i]));
const materialIds = [...new Set(meshIds.flatMap(id => original.meshes[id].primitives.map(p => p.material)))];
const materialMap = new Map(materialIds.map((id, i) => [id, i]));
const accessorIds = [...new Set(meshIds.flatMap(id => original.meshes[id].primitives.flatMap(p => [...Object.values(p.attributes), p.indices])))];
const accessorMap = new Map(accessorIds.map((id, i) => [id, i]));
const views = [], chunks = [], images = [], textures = [];
let byteLength = 0;
function addView(bytes) {
  const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4); bytes.copy(padded);
  const id = views.length;
  views.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length });
  chunks.push(padded); byteLength += padded.length;
  return id;
}
const geometryViews = new Map();
const accessors = accessorIds.map(id => {
  const a = structuredClone(original.accessors[id]), view = original.bufferViews[a.bufferView];
  if (!geometryViews.has(a.bufferView)) {
    const i = addView(originalBin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength));
    if (view.byteStride) views[i].byteStride = view.byteStride;
    geometryViews.set(a.bufferView, i);
  }
  a.bufferView = geometryViews.get(a.bufferView); return a;
});
function resize(png) {
  const width = Math.min(2048, png.width), height = Math.min(2048, png.height);
  const data = Buffer.alloc(width * height * 4);
  const sx = png.width / width, sy = png.height / height;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) {
    let sum = 0, count = 0;
    for (let yy = Math.floor(y * sy); yy < Math.floor((y + 1) * sy); yy++)
      for (let xx = Math.floor(x * sx); xx < Math.floor((x + 1) * sx); xx++) { sum += png.data[(yy * png.width + xx) * 4 + c]; count++; }
    data[(y * width + x) * 4 + c] = Math.round(sum / count);
  }
  return { width, height, data };
}
function decode(textureIndex) {
  const image = original.images[original.textures[textureIndex].source], view = original.bufferViews[image.bufferView];
  return resize(PNG.sync.read(originalBin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength)));
}
function addTexture(png, name) {
  const bytes = PNG.sync.write(png), image = images.length;
  images.push({ name, bufferView: addView(bytes), mimeType: 'image/png' });
  textures.push({ source: image }); return textures.length - 1;
}
function normals(png) {
  const { width, height } = png, values = new Float32Array(width * height), output = Buffer.alloc(width * height * 4);
  for (let i = 0; i < values.length; i++) values[i] = (png.data[i * 4] * 0.2126 + png.data[i * 4 + 1] * 0.7152 + png.data[i * 4 + 2] * 0.0722) / 255;
  const value = (x, y) => values[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    // Modest relief inferred from grain in albedo, not a measured height scan.
    const dx = (value(x + 1, y - 1) + 2 * value(x + 1, y) + value(x + 1, y + 1)
      - value(x - 1, y - 1) - 2 * value(x - 1, y) - value(x - 1, y + 1)) * 0.65;
    const dy = (value(x - 1, y + 1) + 2 * value(x, y + 1) + value(x + 1, y + 1)
      - value(x - 1, y - 1) - 2 * value(x, y - 1) - value(x + 1, y - 1)) * 0.65;
    const length = Math.hypot(dx, dy, 1), i = (y * width + x) * 4;
    output.set([Math.round((-dx / length * 0.5 + 0.5) * 255), Math.round((-dy / length * 0.5 + 0.5) * 255),
      Math.round((1 / length * 0.5 + 0.5) * 255), 255], i);
  }
  return { width, height, data: output };
}
const materials = materialIds.map(id => {
  const mat = structuredClone(original.materials[id]), diffuse = decode(mat.pbrMetallicRoughness.baseColorTexture.index);
  mat.pbrMetallicRoughness.baseColorTexture.index = addTexture(diffuse, `${mat.name}-color`);
  mat.pbrMetallicRoughness.metallicRoughnessTexture.index = addTexture(decode(mat.pbrMetallicRoughness.metallicRoughnessTexture.index), `${mat.name}-orm`);
  mat.pbrMetallicRoughness.metallicFactor = 0;
  const normal = normals(diffuse);
  fs.writeFileSync(`${directory}${mat.name}-normal.png`, PNG.sync.write(normal));
  mat.normalTexture = { index: addTexture(normal, `${mat.name}-normal`), scale: 0.5 };
  return mat;
});
const nodes = nodeIds.map(id => {
  const node = structuredClone(original.nodes[id]);
  if (node.children) node.children = node.children.filter(i => selected.has(i)).map(i => nodeMap.get(i));
  if (node.mesh !== undefined) node.mesh = meshMap.get(node.mesh);
  return node;
});
const meshes = meshIds.map(id => {
  const mesh = structuredClone(original.meshes[id]);
  for (const p of mesh.primitives) {
    p.attributes = Object.fromEntries(Object.entries(p.attributes).map(([name, accessor]) => [name, accessorMap.get(accessor)]));
    p.indices = accessorMap.get(p.indices); p.material = materialMap.get(p.material);
  }
  return mesh;
});
const result = { asset: { version: '2.0', generator: 'Cabin modular fence preparation' }, scene: 0,
  scenes: [{ nodes: [nodeMap.get(0)] }], nodes, meshes, materials, accessors, textures, images,
  bufferViews: views, buffers: [{ byteLength }] };
const jsonBytes = Buffer.from(JSON.stringify(result)), json = Buffer.alloc(Math.ceil(jsonBytes.length / 4) * 4, 0x20); jsonBytes.copy(json);
const binary = Buffer.concat(chunks), header = Buffer.alloc(20), binHeader = Buffer.alloc(8);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + json.length + binary.length, 8);
header.writeUInt32LE(json.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
binHeader.writeUInt32LE(binary.length, 0); binHeader.writeUInt32LE(0x004e4942, 4);
const output = Buffer.concat([header, json, binHeader, binary]);
fs.writeFileSync(`${directory}wood_fence_modules.glb`, output);
fs.writeFileSync(`${directory}material-notes.json`, JSON.stringify({ source: 'public/glb/wood_fence.glb', prototypes,
  normalMethod: 'subtle tangent-space Sobel gradients inferred from albedo luminance', normalScale: 0.5,
  textureResolution: 'at most 2048 x 2048', sourceBytes: source.length, preparedBytes: output.length }, null, 2) + '\n');
console.log(`Prepared rounded fence panels, post and single gate with normal maps (${(output.length / 1048576).toFixed(1)} MiB).`);
