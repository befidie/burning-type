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
