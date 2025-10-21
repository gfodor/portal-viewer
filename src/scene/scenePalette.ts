import { DEFAULT_COLOR } from '../passes/_shaderSnippets/shading.wgsl.ts';

/** Scene-wide palette state */
let _paletteData: Float32Array | undefined = undefined;
let _paletteBuffer: GPUBuffer | undefined = undefined;
let _paletteVersion = 0;

/** WGSL snippet for palette buffer (array<vec3f> has 16B stride in storage) */
export const BUFFER_SCENE_PALETTE = (bindingIdx: number) => /* wgsl */ `
@group(0) @binding(${bindingIdx})
var<storage, read> _scenePalette: array<vec3f>;
`;

/** Set/replace scene palette data. Accepts array of float RGB triplets [r,g,b,...] in 0..1 */
export function setScenePalette(device: GPUDevice, rgbTriplets: Float32Array) {
  if (rgbTriplets.length % 3 !== 0) {
    throw new Error('Scene palette must be vec3f-packed (length % 3 == 0)');
  }
  _paletteData = rgbTriplets;
  _paletteVersion++;
  // (Re)create GPU buffer with 16B stride per palette entry to match storage layout.
  if (_paletteBuffer) {
    _paletteBuffer.destroy();
    _paletteBuffer = undefined;
  }
  const entryCount = rgbTriplets.length / 3;
  const paddedBytes = Math.max(entryCount, 1) * 16; // ensure at least one stride to satisfy minBindingSize.
  _paletteBuffer = device.createBuffer({
    label: 'scene-palette',
    size: paddedBytes,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  if (entryCount > 0) {
    device.queue.writeBuffer(_paletteBuffer, 0, rgbTriplets);
  }
}

/** Ensure there's at least a default palette (single grey color) */
export function ensureDefaultScenePalette(device: GPUDevice) {
  if (!_paletteData) {
    const def = new Float32Array([DEFAULT_COLOR[0], DEFAULT_COLOR[1], DEFAULT_COLOR[2]]);
    setScenePalette(device, def);
  }
}

/** Retrieve GPU buffer for palette (ensures existence) */
export function getScenePaletteBuffer(device: GPUDevice): GPUBuffer {
  ensureDefaultScenePalette(device);
  if (!_paletteBuffer) {
    // Should not happen, but be safe:
    setScenePalette(
      device,
      new Float32Array([DEFAULT_COLOR[0], DEFAULT_COLOR[1], DEFAULT_COLOR[2]])
    );
  }
  return _paletteBuffer!;
}

/** Helper to produce a GPUBindGroupEntry for the palette binding */
export function bindScenePalette(bindingIdx: number, device: GPUDevice): GPUBindGroupEntry {
  return {
    binding: bindingIdx,
    resource: { buffer: getScenePaletteBuffer(device) },
  };
}

/** Access current palette data (for CPU test decoding, etc.) */
export function getScenePaletteData(): Float32Array | undefined {
  return _paletteData;
}
