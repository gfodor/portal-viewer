export const SNIPPET_SHADING = /* wgsl */ `

struct Material {
  positionWS: vec3f,
  albedo: vec3f,
};

fn createDefaultMaterial(
  material: ptr<function, Material>,
  positionWS: vec4f
){
  (*material).positionWS = positionWS.xyz;
  (*material).albedo = positionToRgb(positionWS.xyz);
}

fn doShading(material: Material) -> vec3f {
  return unlitShade(material);
}

`;
