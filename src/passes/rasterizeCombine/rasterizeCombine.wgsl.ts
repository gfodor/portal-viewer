import { FULLSCREEN_TRIANGLE_POSITION } from '../_shaderSnippets/fullscreenTriangle.wgsl.ts';
import { BUFFER_SOFTWARE_RASTERIZER_RESULT } from '../rasterizeSw/rasterizeSwPass.wgsl.ts';
import * as SHADER_SNIPPETS from '../_shaderSnippets/shaderSnippets.wgls.ts';
import { RenderUniformsBuffer } from '../renderUniformsBuffer.ts';
import { SNIPPET_SHADING_UNLIT } from '../_shaderSnippets/unlit.wgsl.ts';
import {
  SHADING_MODE_HW_SW_IMPOSTOR,
  SHADING_MODE_NORMALS,
} from '../../constants.ts';
import { BUFFER_SCENE_PALETTE } from '../../scene/scenePalette.ts';

export const SHADER_PARAMS = {
  bindings: {
    renderUniforms: 0,
    softwareRasterizerResult: 1,
    scenePalette: 2, // NEW
  },
};

///////////////////////////
/// SHADER CODE
/// I wish I could use compute pass, but WGSL has.. problems
///////////////////////////
const b = SHADER_PARAMS.bindings;

export const SHADER_CODE = () => /* wgsl */ `

${FULLSCREEN_TRIANGLE_POSITION}
${SHADER_SNIPPETS.NORMALS_UTILS}
${SNIPPET_SHADING_UNLIT}

${RenderUniformsBuffer.SHADER_SNIPPET(b.renderUniforms)}
${BUFFER_SOFTWARE_RASTERIZER_RESULT(b.softwareRasterizerResult, 'read')}
${BUFFER_SCENE_PALETTE(b.scenePalette)}

@vertex
fn main_vs(
  @builtin(vertex_index) VertexIndex : u32
) -> @builtin(position) vec4f {
  return getFullscreenTrianglePosition(VertexIndex);
}

struct FragmentOutput {
  @builtin(frag_depth) fragDepth: f32,
  @location(0) color: vec4<f32>,
};

@fragment
fn main_fs(
  @builtin(position) positionPxF32: vec4<f32>
) -> FragmentOutput {
  var result: FragmentOutput;

  let fragPositionPx = vec2u(positionPxF32.xy);
  let viewportSize: vec2f = _uniforms.viewport.xy;

  // sample software rasterizer
  let swRasterizerIdx: u32 = u32(positionPxF32.y) * u32(viewportSize.x) + u32(positionPxF32.x);
  let swRasterizerResU32: u32 = _softwareRasterizerResult[swRasterizerIdx];

  if (swRasterizerResU32 == 0u){
    discard;
  }

  // decode depth and write it out (so occlusion in next frame still works)
  let swRasterDepth: u32 = swRasterizerResU32 >> 16;
  let swRasterDepthF32: f32 = 1.0 - f32(swRasterDepth) / 65535.0;
  result.fragDepth = swRasterDepthF32;

  let shadingMode = getShadingMode(_uniforms.flags);

  if (shadingMode == ${SHADING_MODE_NORMALS}u) {
    // Normals are no longer stored in SW payload. Show placeholder (magenta).
    result.color = vec4f(1.0, 0.0, 1.0, 1.0);

  } else if (shadingMode == ${SHADING_MODE_HW_SW_IMPOSTOR}u) {
    result.color = vec4f(0., 1., 0., 1.);

  } else {
    // Unlit shaded view: resolve palette color from 16-bit index
    let palIdx: u32 = swRasterizerResU32 & 0x0000ffffu;
    let c: vec3f = _scenePalette[palIdx];
    result.color = vec4f(c, 1.0);
  }

  return result;
}

`;
