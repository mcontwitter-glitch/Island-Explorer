// Shader code injected into the island terrain material (and the lab tiles).
export const GROUND_PARS = String.raw`
precision highp sampler2DArray;
uniform sampler2DArray uGA; uniform sampler2DArray uGB; uniform sampler2D uFp;
uniform vec3 uGPlayer; uniform vec4 uFpRect; uniform float uGRadius; uniform float uGTile; uniform float uGOwn; uniform float uGTime;
uniform float uGSurf[7]; uniform float uGAmp[12]; uniform float uGSoft[12]; uniform float uGWet[12];
vec2 gFp(vec2 xz) { vec2 f = (xz - uFpRect.xy) / uFpRect.z + 0.5; vec2 e = smoothstep(0.0, 0.06, f) * smoothstep(1.0, 0.94, f);
  return texture2D(uFp, f).rg * e.x * e.y * uFpRect.w; }
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

// Expects: vec3 c (albedo), vec3 nW (world normal), float tRough, float rough, float wet, vec3 wp, vec3 gN, float viewDist,
// class weights wr wg wf ws ww wx wm and wt. Writes gFade / gRough for the roughness hook.
export const GROUND_APPLY = String.raw`
float gFade = 0.0, gRough = 0.9;
{
  float pd = length(wp.xz - uGPlayer.xz);
  gFade = (1.0 - smoothstep(uGRadius * 0.55, uGRadius, pd)) * smoothstep(0.6, 0.85, gN.y) * smoothstep(-2.2, -0.9, wp.y) * (1.0 - smoothstep(45.0, 70.0, viewDist));
  if (gFade > 0.001) {
    // the two strongest terrain classes pick their close-up surfaces
    float cw[7]; cw[0] = wr; cw[1] = wg; cw[2] = wf; cw[3] = ws; cw[4] = ww; cw[5] = wx; cw[6] = wm;
    int i1 = 0; for (int k = 1; k < 7; k++) if (cw[k] > cw[i1]) i1 = k;
    int i2 = i1 == 0 ? 1 : 0; for (int k = 0; k < 7; k++) if (k != i1 && cw[k] > cw[i2]) i2 = k;
    float sA = uGSurf[i1], sB = uGSurf[i2];
    float bw = cw[i2] / max(cw[i1] + cw[i2], 1e-4);
    if (sA == sB) bw = 0.0;
    int iA = int(sA + 0.5), iB = int(sB + 0.5);
    float aA = uGAmp[iA], aB = uGAmp[iB];
    float soft = mix(uGSoft[iA], uGSoft[iB], bw);
    float wetS = max(mix(uGWet[iA], uGWet[iB], bw), clamp(wet * 1.4, 0.0, 1.0));
    const float PD = 0.055, RIM = 0.016; // print depth / rim height (m)
    float top = max(aA, aB) + RIM * soft;
    float bot = PD * soft + 0.002;
    vec2 xz = wp.xz;
    // height-blend so sand fills between pebbles etc. instead of a soft cross-fade
    #define GH(P, HA, HB) { HA = texture(uGA, vec3((P) / uGTile, sA)).a; HB = texture(uGA, vec3((P) / uGTile, sB)).a; }
    float hA, hB;
#if GROUND_STEPS > 0
    { // parallax occlusion: march the view ray down through the relief (prints included)
      vec3 V = normalize(cameraPosition - wp);
      float vy = max(V.y, 0.3);
      float span = top + bot;
      vec2 dxz = -V.xz / vy * span / float(GROUND_STEPS) * gFade;
      float dh = span / float(GROUND_STEPS);
      float rayH = top, prevH = top, prevD = 0.0; vec2 p = xz, pp = xz;
      for (int k = 0; k < GROUND_STEPS; k++) {
        GH(p, hA, hB);
        vec2 f = gFp(p);
        float hs = mix(hA * aA, hB * aB, bw) + (f.g * RIM - f.r * PD) * soft;
        float d = rayH - hs;
        if (d <= 0.0) { float t = prevD / max(prevD - d, 1e-5); p = mix(pp, p, t); break; }
        prevD = d; pp = p; p += dxz; rayH -= dh;
      }
      xz = p;
    }
#endif
    vec2 guv = xz / uGTile;
    vec4 A1 = texture(uGA, vec3(guv, sA)), A2 = texture(uGA, vec3(guv, sB));
    vec4 B1 = texture(uGB, vec3(guv, sA)), B2 = texture(uGB, vec3(guv, sB));
    float hb = clamp(bw + (A2.a - A1.a) * 0.6 * step(0.001, bw) * (1.0 - abs(bw - 0.5) * 1.2), 0.0, 1.0);
    hb = sA == sB ? 0.0 : smoothstep(0.2, 0.8, hb);
    vec3 dA = mix(A1.rgb, A2.rgb, hb);
    vec3 mA = mix(textureLod(uGA, vec3(0.5, 0.5, sA), 12.0).rgb, textureLod(uGA, vec3(0.5, 0.5, sB), 12.0).rgb, hb);
    // surface gradient (metres per metre) from both layers
    vec2 g1 = (B1.xy - 0.5) * 128.0 * aA / uGTile, g2 = (B2.xy - 0.5) * 128.0 * aB / uGTile;
    vec2 grad = mix(g1, g2, hb);
    // footprints: depth, rim, and their slope
    float e = uFpRect.z / 512.0 * 1.5;
    vec2 f0 = gFp(xz);
    vec2 fx = gFp(xz + vec2(e, 0.0)) - gFp(xz - vec2(e, 0.0)), fz = gFp(xz + vec2(0.0, e)) - gFp(xz - vec2(0.0, e));
    grad += vec2(fx.g * RIM - fx.r * PD, fz.g * RIM - fz.r * PD) * soft / (2.0 * e);
    float hTot = mix(A1.a * aA, A2.a * aB, hb) + (f0.g * RIM - f0.r * PD) * soft;
    vec3 dn = normalize(vec3(-grad.x, 1.0, -grad.y));
    dn = normalize(dn + (gN - vec3(0.0, 1.0, 0.0)));
    float cav = mix(B1.a, B2.a, hb);
    // albedo: keep the island's colour identity, add our own surface detail on top
    vec3 detailed = c * clamp(dA / max(mA, vec3(0.02)), 0.0, 2.5);
    vec3 own = dA * (1.0 + 0.0 * c);
    vec3 cD = mix(detailed, own, uGOwn);
    cD *= 0.82 + 0.36 * cav;
    float press = f0.r * soft;
    cD *= 1.0 - 0.22 * clamp(press, 0.0, 1.0);                  // compacted ground is darker
    if (iA == 6 || iB == 6) cD = mix(cD, cD * vec3(0.82, 0.9, 1.08), clamp(press, 0.0, 1.0) * float(iA == 6 ? 1.0 - hb : hb)); // blue snow shadows
    float rD = mix(B1.b, B2.b, hb);
    // wetness: darker, glossier; water pools in troughs and inside prints
    float wetness = clamp(wetS, 0.0, 1.0);
    cD *= mix(1.0, 0.72, wetness * (1.0 - uGWet[iA] * (1.0 - hb)));
    rD = mix(rD, min(rD, 0.28), wetness);
    float waterLvl = mix(0.25, 0.42, wetness) * max(aA, aB) - 0.012 * press;
    float pool = wetness * smoothstep(waterLvl + 0.002, waterLvl - 0.004, hTot) * smoothstep(0.0, 0.3, wetness + press);
    pool = max(pool, wetness * smoothstep(0.25, 0.6, press) * step(0.5, wetness));
    cD = mix(cD, cD * vec3(0.5, 0.55, 0.6), pool * 0.8);
    rD = mix(rD, 0.03, pool);
    dn = normalize(mix(dn, gN, pool * 0.9));
    // glints on snow and crystal
    if (iA == 6 || iA == 11) { float gl = step(0.996, gHash(floor(xz * 180.0))); rD = mix(rD, 0.08, gl); cD += gl * 0.25; }
    c = mix(c, cD, gFade);
    nW = normalize(mix(nW, dn, gFade));
    gRough = rD;
  }
}
`;
