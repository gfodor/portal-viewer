import { SHADING_MODE_NORMALS } from '../../constants.ts';
import { BUFFER_INSTANCES } from '../../scene/naniteBuffers/instancesBuffer.ts';
import { SNIPPET_SHADING_UNLIT } from '../_shaderSnippets/unlit.wgsl.ts';
import * as SHADER_SNIPPETS from '../_shaderSnippets/shaderSnippets.wgls.ts';
import { RenderUniformsBuffer } from '../renderUniformsBuffer.ts';
import { BUFFER_VERTEX_COLOR_IDX } from '../../scene/naniteBuffers/index.ts';
import { BUFFER_SCENE_PALETTE } from '../../scene/scenePalette.ts';

export const SHADER_PARAMS = {
  bindings: {
    renderUniforms: 0,
    instancesTransforms: 1,
    vertexColorIdx: 2,
    scenePalette: 3,
  },
};

///////////////////////////
/// SHADER CODE
///////////////////////////
const b = SHADER_PARAMS.bindings;

export const SHADER_CODE = () => /* wgsl */ `

${SHADER_SNIPPETS.GET_MVP_MAT}
${SHADER_SNIPPETS.GET_RANDOM_COLOR}
${SHADER_SNIPPETS.NORMALS_UTILS}
${SNIPPET_SHADING_UNLIT}

${RenderUniformsBuffer.SHADER_SNIPPET(b.renderUniforms)}
${BUFFER_INSTANCES(b.instancesTransforms)}
${BUFFER_VERTEX_COLOR_IDX(b.vertexColorIdx)}
${BUFFER_SCENE_PALETTE(b.scenePalette)}

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) positionWS: vec4f,
  @location(1) normalWS: vec3f,
  @location(2) colorVS: vec3f,
  @location(3) @interpolate(flat) instanceIdx: u32,
};

@vertex
fn main_vs(
  @location(0) inWorldPos : vec3f,
  @location(1) inNormal : vec3f,
  @location(2) inUV : vec2f, // kept for stride compatibility, unused
  @builtin(vertex_index) inVertexIndex: u32,
  @builtin(instance_index) inInstanceIndex: u32,
) -> VertexOutput {
  var result: VertexOutput;

  let modelMat = _getInstanceTransform(inInstanceIndex);
  let mvpMatrix = getMVP_Mat(modelMat, _uniforms.viewMatrix, _uniforms.projMatrix);
  let vertexPos = vec4<f32>(inWorldPos.xyz, 1.0);
  var projectedPosition = mvpMatrix * vertexPos;
  let positionWS = modelMat * vertexPos;
  result.position = projectedPosition;
  result.positionWS = positionWS;
  result.instanceIdx = inInstanceIndex;
  result.normalWS = transformNormalToWorldSpace(modelMat, inNormal);

  // Resolve color from per-vertex palette index
  let palIdx = _getVertexColorIdx(inVertexIndex) & 0x0000ffffu;
  result.colorVS = _scenePalette[palIdx];

  return result;
}

@fragment
fn main_fs(fragIn: VertexOutput) -> @location(0) vec4<f32> {
  // not enough data for most of debug modes
  let shadingMode = getShadingMode(_uniforms.flags);
  var color: vec3f;
  var alpha = 1.0;

  if (shadingMode == ${SHADING_MODE_NORMALS}u) {
    color = abs(normalize(fragIn.normalWS));
  } else {
    color = fragIn.colorVS;
  }

  return vec4(color.xyz, alpha);
}
`;
