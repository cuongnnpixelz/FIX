// Repack the existing GLB with smaller textures; preserve geometry, rig and animation.
// Uses the local QA browser (port 9225) for image decoding/encoding, with no external service.
import { readFileSync, writeFileSync } from 'node:fs';
import { connectMobile } from './mobile-browser.mjs';
const source = readFileSync('public/vest.glb');
const jsonLength = source.readUInt32LE(12);
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength));
const binary = source.subarray(28 + jsonLength);
const replacements = new Map();
const browser = await connectMobile();
try {
  for (const image of gltf.images) {
    const view = gltf.bufferViews[image.bufferView];
    const encoded = binary.subarray(view.byteOffset, view.byteOffset + view.byteLength).toString('base64');
    const result = await browser.evaluate(`(async () => {
      const image = new Image(); image.src = 'data:${image.mimeType};base64,${encoded}'; await image.decode();
      const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('${image.mimeType}', .88).split(',')[1];
    })()`);
    replacements.set(image.bufferView, Buffer.from(result, 'base64'));
  }
} finally { browser.close(); }
const chunks = []; let offset = 0;
for (const [index, view] of gltf.bufferViews.entries()) {
  const data = replacements.get(index) || binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
  view.byteOffset = offset; view.byteLength = data.length;
  const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4); data.copy(padded);
  chunks.push(padded); offset += padded.length;
}
gltf.buffers[0].byteLength = offset;
gltf.asset.generator = 'Sign Studio mobile texture optimization (1024px)';
const json = Buffer.from(JSON.stringify(gltf));
const jsonPadded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20); json.copy(jsonPadded);
const header = Buffer.alloc(20); header.write('glTF'); header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonPadded.length + offset, 8); header.writeUInt32LE(jsonPadded.length, 12); header.write('JSON', 16);
const binHeader = Buffer.alloc(8); binHeader.writeUInt32LE(offset); binHeader.write('BIN\0', 4);
const output = Buffer.concat([header, jsonPadded, binHeader, ...chunks]);
writeFileSync('public/vest-mobile.glb', output);
console.log(`Mobile avatar: ${source.length} -> ${output.length} bytes; rig and geometry preserved.`);
