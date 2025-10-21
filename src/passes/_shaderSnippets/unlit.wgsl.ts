import { DEFAULT_COLOR } from './shading.wgsl.ts';

/** Minimal unlit shading snippet – constant flat grey color */
export const SNIPPET_SHADING_UNLIT = /* wgsl */ `
fn unlitColor() -> vec3f {
  // Use the same default color base as other snippets to keep a consistent grey
  return vec3f(${DEFAULT_COLOR[0]}, ${DEFAULT_COLOR[1]}, ${DEFAULT_COLOR[2]});
}
`;