// Global atmospheric fog: replaces three's fog chunks for every material with a
// distance + height fog that glows warm toward the sun and fades distant islands into haze.
// Underwater (dense FogExp2) it becomes a depth-graded blue/cyan murk.
import * as THREE from 'three';

export function installAtmosphere(sunDir: THREE.Vector3) {
  const S = `vec3(${sunDir.x.toFixed(4)}, ${sunDir.y.toFixed(4)}, ${sunDir.z.toFixed(4)})`;
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vFogDepth = - mvPosition.z;
vFogWorld = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
#ifdef FOG_EXP2
uniform float fogDensity;
#else
uniform float fogNear; uniform float fogFar;
#endif
#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{
  vec3 fRay = vFogWorld - cameraPosition;
  float fDist = length(fRay);
  vec3 fDir = fRay / max(fDist, 1e-3);
  vec3 fSun = ${S};
#ifdef FOG_EXP2
  float fogFactor;
  vec3 fCol = fogColor;
  if (fogDensity > 0.004) {
    // underwater: absorption grows with distance; deeper water is darker & bluer
    float fd = fDist * fogDensity;
    fogFactor = 1.0 - exp(-fd * fd * 0.55 - fd * 0.55);
    float up = clamp(fDir.y * 0.5 + 0.5, 0.0, 1.0);
    float depthK = clamp(-min(vFogWorld.y, cameraPosition.y) / 40.0, 0.0, 1.0);
    fCol = mix(fogColor * vec3(0.55, 0.72, 0.95), fogColor * vec3(1.25, 1.35, 1.25), up);
    fCol = mix(fCol, fCol * vec3(0.35, 0.45, 0.75), depthK * (1.0 - up * 0.5));
  } else {
    // above water: height fog hugging the sea, warm toward the sun, cool elsewhere
    float hRef = max(min(vFogWorld.y, cameraPosition.y + 50.0), -5.0);
    float hK = exp(-max(hRef, 0.0) * 0.0045);
    float fd = fDist * fogDensity;
    fogFactor = (1.0 - exp(-fd * fd * 1.15)) * mix(0.62, 1.0, hK);
    fogFactor = clamp(fogFactor + smoothstep(2600.0, 9000.0, fDist) * 0.35, 0.0, 1.0);
    float sunAmt = pow(max(dot(fDir, fSun), 0.0), 5.0);
    fCol = mix(fogColor, vec3(1.0, 0.80, 0.62), sunAmt * 0.55);
    fCol = mix(fCol, fogColor * vec3(0.82, 0.98, 1.08), (1.0 - sunAmt) * 0.35);
  }
#else
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  vec3 fCol = fogColor;
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fCol, fogFactor);
  if (any(isnan(gl_FragColor.rgb)) || any(isinf(gl_FragColor.rgb))) gl_FragColor.rgb = fCol;
  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(48.0));
}
#endif`;
}
