import { createGPUBuffer } from '../../utils/webgpu.ts';

/** WGSL binding for per-vertex palette indices (u32 for alignment; store 16-bit values zero-extended) */
export const BUFFER_VERTEX_COLOR_IDX = (bindingIdx: number) => /* wgsl */ `
@group(0) @binding(${bindingIdx})
var<storage, read> _vertexColorIdx: array<u32>;
fn _getVertexColorIdx(idx: u32) -> u32 {
  return _vertexColorIdx[idx]; // lower 16 bits used
}
`;

/** Create GPU buffer from a Uint16Array of indices; zero-extend to u32 on upload. */
export function createVertexColorIdxBuffer(
  device: GPUDevice,
  name: string,
  idxU16: Uint16Array
): GPUBuffer {
  // Zero-extend to u32 for WGSL storage buffer alignment
  const u32 = new Uint32Array(idxU16.length);
  for (let i = 0; i < idxU16.length; i++) u32[i] = idxU16[i];
  return createGPUBuffer(
    device,
    `${name}-vertex-color-idx`,
    GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    u32
  );
}