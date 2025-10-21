import { createOriginalMesh } from '../load/createOriginalMesh.ts';
import { LoadedObject } from '../load/loadScene.ts';
import { NaniteObjectBuffers } from '../naniteBuffers/index.ts';
import { NaniteObject } from '../naniteObject.ts';
import { downloadBuffer } from '../../utils/webgpu.ts';
import {
  serializeNode,
  SerializedNaniteObject,
  deserializeNodes,
  ImportError,
} from './types.ts';
import {
  ensureTypedArray,
  formatBytes,
  replaceFileExt,
} from '../../utils/index.ts';
import {
  ParsedMesh,
  splitVerticesWithAttributesIntoSeparateLists,
} from '../objLoader.ts';
import { assertValidNaniteObject } from '../utils/assertValidNaniteObject.ts';
import { ObjectLoaderParams, createImpostors } from '../load/loadObject.ts';
import { getProfilerTimestamp } from '../../gpuProfiler.ts';
import {
  BYTES_U32,
  CONFIG,
  MODELS_DIR,
  VERTS_IN_TRIANGLE,
} from '../../constants.ts';
import { setScenePalette } from '../scenePalette.ts';

export async function exportToFile(
  device: GPUDevice,
  object: LoadedObject,
  outputPathJson: string,
  outputPathBin: string
) {
  const { naniteObject, parsedMesh } = object;

  const allMeshlets = naniteObject.allMeshlets.map(serializeNode);
  // console.log(allMeshlets);

  const meshletIndexBufferData = await downloadBuffer(
    device,
    Uint32Array,
    naniteObject.buffers.indexBuffer
  );

  // For now, we assume current scene palette has been set elsewhere (default grey if none).
  // The per-vertex indices live in parsedMesh.vertexColorIdx (zeros by default).
  const paletteDataF32 = new Float32Array([ /* Placeholder: single grey or actual scene palette stored elsewhere */ ]);
  const hasIdx = (parsedMesh as any).vertexColorIdx instanceof Uint16Array;
  const vertexColorIdxU16: Uint16Array = hasIdx
    ? (parsedMesh as any).vertexColorIdx
    : new Uint16Array(parsedMesh.vertexCount);

  const serializedNaniteObj: SerializedNaniteObject = {
    exporterVersion: 1,
    name: naniteObject.name,
    bounds: naniteObject.bounds,
    allMeshlets,
    roots: naniteObject.roots.map((n) => n.id),
    lodLevelCount: naniteObject.lodLevelCount,
    parsedMesh: {
      vertexCount: parsedMesh.vertexCount,
      positionsStride: parsedMesh.positionsStride,
      verticesAndAttributesStride: parsedMesh.verticesAndAttributesStride,
      indicesCount: parsedMesh.indicesCount,
      bounds: parsedMesh.bounds,
    },
    // NEW: palette metadata; actual palette block goes into .bin
    paletteCount: Math.floor(paletteDataF32.length / 3),
  };

  const str = JSON.stringify(serializedNaniteObj, (_key, value) => {
    if (value !== undefined) {
      if (value instanceof Float32Array || value instanceof Uint32Array) {
        return Array.from(value);
      }
    }
    return value;
  });
  await Deno.writeTextFile(outputPathJson, str);

  // write binary file blocks in order:
  // verticesAndAttributes | indices | meshletIndices | palette (f32*3) | vertexColorIdx (u16)
  const fileBin = await Deno.create(outputPathBin);
  const writerBin = fileBin.writable.getWriter();
  console.log(`Writing vertex buffer: ${formatBytes(parsedMesh.verticesAndAttributes.byteLength)}`);
  await writeTypedArray(writerBin, parsedMesh.verticesAndAttributes);
  console.log(`Writing original index buffer: ${formatBytes(parsedMesh.indices.byteLength)}`);
  await writeTypedArray(writerBin, parsedMesh.indices);
  console.log(`Writing meshlets' index buffer: ${formatBytes(meshletIndexBufferData.byteLength)}`);
  await writeTypedArray(writerBin, meshletIndexBufferData);
  console.log(`Writing palette: ${formatBytes(paletteDataF32.byteLength)}`);
  await writerBin.write(new Uint8Array(paletteDataF32.buffer));
  console.log(`Writing vertexColorIdx: ${formatBytes(vertexColorIdxU16.byteLength)}`);
  await writerBin.write(new Uint8Array(vertexColorIdxU16.buffer));
  await writerBin.close();
}

function writeTypedArray(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  data: Uint32Array | Float32Array
) {
  return writer.write(new Uint8Array(data.buffer));
}

export async function importFromFile(
  params: ObjectLoaderParams,
  jsonText: string
) {
  const { device, instances, name, objectDef, progressCb, addTimer } = params;

  let timerStart = getProfilerTimestamp();
  const jsonObj: SerializedNaniteObject = JSON.parse(jsonText);
  addTimer('JSON parsing', timerStart);

  // read binary file
  const binaryFilePath = replaceFileExt(
    `${MODELS_DIR}/${objectDef.file}`,
    '.bin'
  );
  const binaryFileContent = await readObjectBinaryFile(jsonObj, binaryFilePath);

  // split optimized vertex buffer into per-attribute copies
  const attributes = splitVerticesWithAttributesIntoSeparateLists(
    binaryFileContent.verticesAndAttributes
  );

  // create basic mesh representation
  const parsedMesh: ParsedMesh = {
    ...jsonObj.parsedMesh,
    positions: ensureTypedArray(Float32Array, attributes.positions),
    normals: ensureTypedArray(Float32Array, attributes.normals),
    uv: ensureTypedArray(Float32Array, attributes.uv),
    verticesAndAttributes: ensureTypedArray(
      Float32Array,
      binaryFileContent.verticesAndAttributes
    ),
    indices: ensureTypedArray(Uint32Array, binaryFileContent.indices),
  };
  // NEW: attach per-vertex color index data to parsedMesh so NaniteObjectBuffers can upload it
  (parsedMesh as any).vertexColorIdx = binaryFileContent.vertexColorIdx;

  // Ensure scene palette is set from imported data (per-scene)
  setScenePalette(device, binaryFileContent.palette);

  const originalMesh = createOriginalMesh(device, name, parsedMesh);

  // create nanite buffers
  const buffers = new NaniteObjectBuffers(
    device,
    name,
    originalMesh,
    parsedMesh,
    jsonObj.allMeshlets.map((m) => ({
      indices: m.triangleCount * 3,
      lodLevel: m.lodLevel,
    })),
    instances.count
  );

  // create impostors
  const impostors = await createImpostors(
    params,
    name,
    originalMesh,
    parsedMesh
  );

  // create nanite object
  await progressCb?.(name, `Uploading '${name}' data to the GPU`);
  timerStart = getProfilerTimestamp();
  const naniteObject = new NaniteObject(
    name,
    jsonObj.bounds,
    originalMesh,
    buffers,
    impostors,
    instances
  );
  device.queue.writeBuffer(
    naniteObject.buffers.indexBuffer,
    0,
    binaryFileContent.meshletIndices,
    0
  );

  // set meshlet data
  const allMeshlets = deserializeNodes(jsonObj.allMeshlets);
  naniteObject.allMeshlets.push(...allMeshlets);
  jsonObj.roots.forEach((id) => {
    const n = allMeshlets.find((n) => n.id === id);
    if (n == undefined) {
      throw new ImportError(`Root node with id='${id}' does not exist`);
    }
    naniteObject.roots.push(n);
  });
  naniteObject.lodLevelCount =
    allMeshlets.reduce((acc, m) => Math.max(acc, m.lodLevel), 0) + 1;

  // upload meshlet data to the GPU
  naniteObject.finalizeNaniteObject(device);
  addTimer('Finalize nanite object', timerStart);

  assertValidNaniteObject(naniteObject);

  // print stats
  if (!CONFIG.isTest) {
    naniteObject.printStats();
  }

  return {
    originalMesh,
    parsedMesh,
    naniteObject,
  };
}

async function readObjectBinaryFile(
  jsonObj: SerializedNaniteObject,
  path: string
) {
  const mesh = jsonObj.parsedMesh;
  const verticesBytes = mesh.vertexCount * mesh.verticesAndAttributesStride;
  const indicesBytes = mesh.indicesCount * BYTES_U32;
  const meshletTriangles = jsonObj.allMeshlets.reduce(
    (acc, m) => acc + m.triangleCount,
    0
  );
  const meshletIndicesBytes = meshletTriangles * VERTS_IN_TRIANGLE * BYTES_U32;

  const bytesBuffer = await CONFIG.loaders.binaryFileReader(path);
  let offset = 0;

  // mesh vertex buffer
  const verticesAndAttributes = new Float32Array(
    bytesBuffer.slice(offset, offset + verticesBytes)
  );
  offset += verticesBytes;

  // mesh index buffer
  const indices = new Uint32Array(
    bytesBuffer.slice(offset, offset + indicesBytes)
  );
  offset += indicesBytes;

  // meshlet index buffer
  const meshletIndices = new Uint32Array(
    bytesBuffer.slice(offset, offset + meshletIndicesBytes)
  );
  offset += meshletIndicesBytes;

  // NEW: palette (f32*3) then vertexColorIdx (u16)
  const paletteCount = jsonObj.paletteCount ?? 1;
  const paletteBytes = paletteCount * 3 * Float32Array.BYTES_PER_ELEMENT;
  const palette = new Float32Array(bytesBuffer.slice(offset, offset + paletteBytes));
  offset += paletteBytes;

  const vertexColorIdx = new Uint16Array(
    bytesBuffer.slice(offset, offset + mesh.vertexCount * 2)
  );
  offset += mesh.vertexCount * 2;

  return { verticesAndAttributes, indices, meshletIndices, palette, vertexColorIdx };
}

function assertByteSize<T extends Uint32Array | Float32Array>(
  type: string,
  data: T,
  expectedBytes: number
) {
  if (data.byteLength !== expectedBytes) {
    throw new ImportError(`Invalid binary ${type}. Expected ${expectedBytes} bytes, got ${data.byteLength}`); // prettier-ignore
  }
}

// deno-lint-ignore no-unused-vars
function assertSameBuffer<T extends Uint32Array | Float32Array>(a: T, b: T) {
  if (a.length !== b.length) {
    throw new Error(`Different length: ${a.length} vs ${b.length}`);
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      throw new Error(`Different data at idx=${i}: ${a[i]} vs ${b[i]}`);
    }
  }
}
