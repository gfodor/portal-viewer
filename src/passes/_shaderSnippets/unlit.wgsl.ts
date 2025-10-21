export const SNIPPET_SHADING_UNLIT = /* wgsl */ `

fn unlitShade(material: Material) -> vec3f {
  return material.albedo;
}

fn positionToRgb(positionWS: vec3f) -> vec3f {
  return positionWS;
}

`;
