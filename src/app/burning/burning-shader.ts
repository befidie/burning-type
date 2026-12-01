/**
 * Burning Type fragment program.
 *
 * Textures (both sampled in product-scene UV, y-up):
 * - uMask.r  — crisp text mask at render resolution.
 * - uHeat.g  — text mask dragged along the wind with linear falloff (flame source field).
 * - uHeat.b  — softened text mask used to keep letter interiors readable.
 * - uHeat.a  — longer wind smear that bounds where embers may appear.
 *
 * - uMaskB/uHeatB — the same two textures for the morph target (bound to the source when off).
 * - uSdf.rg — signed distance of the source (r) and morph target (g), 0.5 at the edge.
 *
 * Morph: uMorph is the loop weight (0 source → 1 target), uPulse = sin(pi * uMorph). The flame
 * fields are blended, and the letters follow the blended distance field with melt noise in the
 * middle of the change; at both ends the crisp masks are used unchanged.
 *
 * Burn into fire (uDissolve, uDissolveReach): the letter mask is extruded along the wind by a
 * moving flame-like noise (tongues grow out of the letter tops) and eroded where the letters
 * face the flames, so letters and flames read as one burning shape. The noise uses the same
 * t / t - L blend as the flames, so the loop stays seamless.
 *
 * Output is a premultiplied transparent foreground; the runtime owns the background.
 * The loop is seamless: the flame field is evaluated at time t and t - L and blended
 * with a variance-preserving quarter-circle weight, so progress 0 and 1 are identical.
 */
export const BURNING_VERTEX_SHADER = `
attribute vec2 p;
varying vec2 uv;
void main() {
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const BURNING_FRAGMENT_SHADER = `
precision highp float;
varying vec2 uv;
uniform sampler2D uMask;
uniform sampler2D uHeat;
uniform sampler2D uMaskB;
uniform sampler2D uHeatB;
uniform sampler2D uSdf;
uniform float uMorphOn, uMorph, uPulse, uMelt;
uniform float uDissolve, uDissolveReach, uFireHeight;
uniform vec2 uRes;
uniform float uProgress, uLoopLength;
uniform float uAmount, uWarp, uScale, uAngle, uBend, uEmbers, uSoft, uSeed, uGrain, uProtect, uBlend;
uniform vec3 uTextColor, uFireColor;
uniform float uTextAlpha;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = r * p * 2.02 + 11.7; a *= 0.5; }
  return v / 0.875;
}

vec4 heatAt(vec2 p) {
  vec4 a = texture2D(uHeat, p);
  if (uMorphOn < 0.5) return a;
  return mix(a, texture2D(uHeatB, p), uMorph);
}

float flameField(float t) {
  float aspect = uRes.x / uRes.y;
  vec2 st = vec2(uv.x * aspect, uv.y);
  vec2 s = vec2(uSeed * 3.17, uSeed * 1.93);
  vec2 Wd = vec2(sin(uAngle), cos(uAngle));
  vec2 Wp = vec2(Wd.y, -Wd.x);
  vec2 fc = vec2(dot(st, Wp), dot(st, Wd)) + s;
  vec2 toUV = vec2(1.0 / aspect, 1.0);

  vec4 h = heatAt(uv);
  float far0 = 1.0 - h.g;

  vec2 q = fc * uScale * vec2(0.9, 0.42) - vec2(0.0, t * 1.15);
  vec2 w = vec2(fbm3(q), fbm3(q * 1.13 + vec2(5.2, 1.3))) - 0.5;
  vec2 dispSt = (w.x * Wp * 1.4 + w.y * Wd * 0.6) * uWarp * 2.0 * (0.15 + 1.6 * far0);
  dispSt -= Wp * far0 * far0 * uBend;
  float heat = heatAt(uv + dispSt * toUV).g;
  float far = 1.0 - heat;

  vec2 q2 = fc * uScale * vec2(1.9, 0.75) + w * 2.2 - vec2(0.0, t * 2.3);
  vec2 w2 = vec2(fbm3(q2 * 0.55 + vec2(1.7, -t * 0.9)), fbm3(q2 * 0.55 + vec2(8.3, -t * 1.1))) - 0.5;
  q2 += w2 * (1.2 + 2.6 * far0) * (uWarp / 0.13);
  float n = fbm3(q2) + (fbm(q2 * 3.1 + 4.4) - 0.5) * 0.18;
  float hl = fbm3(q2 * vec2(1.9, 1.4) + vec2(7.1, -t * 0.8));
  float gate = smoothstep(0.0, 0.04, h.a);
  float nn = clamp((n - 0.5) * 2.6 + 0.5, 0.0, 1.0);
  float rb = 1.0 - abs(2.0 * fbm3(q2 * vec2(1.25, 0.8) + vec2(2.7, -t * 0.6)) - 1.0);
  rb = pow(rb, 2.1);
  float body = 0.1 + 0.75 * rb + 0.55 * nn * rb + 0.25 * (nn - 0.5);
  float field = pow(heat, 0.5) * (body + 0.45 * nn * (1.0 - smoothstep(0.0, 0.15, far)));
  field -= smoothstep(0.56, 0.66, hl) * 0.6 * smoothstep(0.02, 0.35, far);
  float vein = 1.0 - abs(2.0 * fbm3(q2 * vec2(2.3, 1.1) + vec2(3.9, -t * 1.4)) - 1.0);
  field -= smoothstep(0.90, 0.97, vein) * 0.5 * smoothstep(0.0, 0.2, far);
  field *= gate;
  float v = field - mix(1.15, 0.45, uAmount) + uPulse * uMelt * 0.22;
  v -= h.b * uProtect;

  float reach = heatAt(uv + dispSt * toUV * 1.5).a;
  vec2 qe = fc * uScale * vec2(9.0, 5.0) + w * 4.0 + w2 * 2.0 - vec2(0.0, t * 4.2);
  float ne = fbm(qe);
  float eThr = mix(1.0, 0.60, uEmbers);
  float presence = smoothstep(0.02, 0.25, reach) * smoothstep(0.15, 0.6, 1.0 - heat);
  float ember = mix(-1.0, (ne - eThr) * 1.5 + (n - 0.5) * 0.2, presence);
  return max(v, ember);
}

/** Letter coverage before thresholding, following the morph blend when Morph is on. */
float maskAt(vec2 p) {
  float a = texture2D(uMask, p).r;
  if (uMorphOn < 0.5) return a;
  return mix(a, texture2D(uMaskB, p).r, uMorph);
}

/** Letter-melt noise: x = thin rising ridges (tongues), y = streaks (burn holes), zw = smooth warp. */
vec4 meltNoise(float t) {
  float aspect = uRes.x / uRes.y;
  vec2 st = vec2(uv.x * aspect, uv.y);
  vec2 Wd = vec2(sin(uAngle), cos(uAngle));
  vec2 Wp = vec2(Wd.y, -Wd.x);
  vec2 fc = vec2(dot(st, Wp), dot(st, Wd)) + vec2(uSeed * 2.31, uSeed * 0.77);
  vec2 q = fc * uScale * vec2(1.8, 0.6) - vec2(0.0, t * 1.6);
  vec2 w = vec2(fbm3(q * 0.7 + vec2(3.1, -t * 0.7)), fbm3(q * 0.7 + vec2(9.4, -t * 0.9))) - 0.5;
  float ridge = 1.0 - abs(2.0 * fbm3(q + w * 1.6) - 1.0);
  float streak = fbm3(q * vec2(1.7, 1.3) + vec2(4.2, -t * 0.5) + w);
  vec2 qs = fc * uScale * vec2(0.9, 0.45) - vec2(0.0, t * 1.2);
  return vec4(ridge, streak, fbm3(qs + vec2(1.3, 7.7)), fbm3(qs + vec2(6.1, 2.9)));
}

void main() {
  float t = uProgress * uLoopLength;
  float theta = uProgress * 1.5707963;
  float v = flameField(t) * cos(theta) + flameField(t - uLoopLength) * sin(theta);
  float edge = max(uSoft, 0.0015);
  float fire = smoothstep(-edge, edge, v);
  float maskA = texture2D(uMask, uv).r;
  float txt = smoothstep(0.45, 0.55, maskA);
  if (uMorphOn > 0.5) {
    float crisp = smoothstep(0.45, 0.55, mix(maskA, texture2D(uMaskB, uv).r, uMorph));
    vec2 sdf = texture2D(uSdf, uv).rg;
    float aspect = uRes.x / uRes.y;
    vec2 mq = vec2(uv.x * aspect, uv.y) * uScale * 1.6 + vec2(uSeed * 0.7, -t * 0.5);
    float melt = (fbm3(mq) - 0.5) * uMelt * 0.12 * uPulse;
    float d = mix(sdf.r, sdf.g, uMorph) - 0.5 + melt;
    float px = 0.6 / max(uRes.y, 1.0) * 1024.0 / 128.0;
    float shaped = smoothstep(-px, px, d);
    txt = mix(crisp, shaped, smoothstep(0.0, 0.35, uPulse));
  }

  if (uDissolve > 0.001) {
    // Seamless, variance-normalised melt noise (same loop blend as the flames).
    float c = cos(theta), s = sin(theta);
    vec4 mn = (meltNoise(t) * c + meltNoise(t - uLoopLength) * s - 0.5 * (c + s)) / sqrt(c * c + s * s) + 0.5;
    float aspect = uRes.x / uRes.y;
    vec2 up = normalize(vec2(sin(uAngle) / aspect, cos(uAngle)));
    float reach = uDissolveReach * 0.2;
    // Heat haze: the letter outline itself bends with the flame noise where the letters burn,
    // so the cap line ripples into the fire instead of staying a straight cut.
    if (uMorphOn < 0.5) {
      vec2 side = vec2(up.y, -up.x);
      // Flame-source weight: 1 where letters emit flames, fading smoothly towards Flame base.
      float nearTop = heatAt(uv).g;
      vec2 haze = (side * (mn.z - 0.5) * 0.5 + up * (mn.w - 0.5) * 1.8) * uDissolve * reach * 0.8 * nearTop;
      txt = smoothstep(0.45, 0.55, maskAt(uv + haze));
    }
    // Tongues: heat.g falls off linearly above the letter tops over Height, so (1 - g) * Height is
    // the distance above the top. Each ridge gets its own noisy length, and the ridge threshold
    // rises with height so every tongue tapers to a point instead of being cut flat.
    float g = heatAt(uv).g;
    float above = (1.0 - g) * max(uFireHeight, 0.05);
    float tongueLength = uDissolve * reach * (0.25 + 0.95 * mn.y) * smoothstep(0.55, 0.9, mn.x);
    float height01 = above / max(tongueLength, 1e-4);
    float need = 0.66 + 0.32 * height01;
    // heat.g is 8-bit, so height01 is quantised; dither the taper with smooth noise to hide steps.
    height01 += (mn.z - 0.5) * 0.35;
    need = 0.66 + 0.32 * height01;
    float tongue = smoothstep(need - 0.03, need + 0.03, mn.x) * (1.0 - smoothstep(0.8, 1.05, height01));
    tongue *= step(0.0005, tongueLength) * step(0.002, g);
    // Burn holes: streaks eat into the strokes below the letter tops to a ragged, noisy depth.
    float depth = reach * (0.05 + 0.45 * mn.w);
    float topBand = 1.0 - smoothstep(0.35, 0.65, maskAt(uv + up * depth));
    float eat = topBand * smoothstep(1.0 - uDissolve * 0.35, 1.03 - uDissolve * 0.35, mn.y);
    txt = max(txt * (1.0 - eat), tongue * (1.0 - eat));
  }

  vec3 color;
  float alpha;
  if (uBlend > 0.5) {
    float onT = txt * (1.0 - fire) * uTextAlpha;
    float onF = fire * (1.0 - txt);
    alpha = clamp(onT + onF, 0.0, 1.0);
    color = uTextColor * onT + uFireColor * onF;
  } else {
    float onT = txt * uTextAlpha;
    alpha = clamp(onT + fire * (1.0 - onT), 0.0, 1.0);
    color = uTextColor * onT + uFireColor * fire * (1.0 - onT);
  }
  float g = (hash(uv * uRes + fract(uProgress * 97.13) * 91.7) - 0.5) * uGrain;
  color = clamp(color + g * alpha, 0.0, 1.0);
  gl_FragColor = vec4(color, alpha);
}
`;
