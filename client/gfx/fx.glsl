// 全部特效的片段著色。改完執行 pnpm shaders，會產生 fx.tsl.js；不要直接改產生的檔案。
// 每個函式回傳「顯示值」的預乘色：rgb 直接加亮、a 壓暗背景。
float sq(float x) { return x * x; }
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float h21(vec2 q) { vec2 p = fract(q * vec2(123.34, 345.45)); vec2 k = p + dot(p, p + 34.345); return fract(k.x * k.y); }
float vn(vec2 p) { vec2 i = floor(p); vec2 g = fract(p); vec2 f = g * g * (3.0 - 2.0 * g);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 1.7) * 0.15; }

// 刀光是一筆火：u 沿弧長（0 起筆、1 收筆），v 橫過弧寬（1 是外緣刀口）
vec4 slash(vec2 vUv, float uTime, float uHead, float uTail, float uFade, float uBody, float uSeed, vec3 uCol, vec3 uHot) {
  float u = vUv.x;
  float v = vUv.y;
  float back = uHead - u;
  // 敵方斬波（uBody 接近 1）要一眼看清：刀身厚實、少破洞、邊更亮
  float solid = ss(0.35, 0.95, uBody);
  // 筆毛：順著弧拉得很長的絲，越往尾端越稀
  float hair = fbm(vec2(u * 3.2 - uTime * 1.2 + uSeed, v * 15.0 + uSeed * 2.0));
  float fine = vn(vec2(u * 7.0 + uSeed, v * 42.0));
  float torn = fbm(vec2(u * 9.0 + uSeed, v * 5.0 - uTime * 1.5));
  float head = ss(0.0, 0.05, back);
  float age = clamp((uTail - u) * 1.7 + 0.45, 0.0, 1.0);
  float bite = ss(age * 0.95, age * 0.95 + 0.22, hair * 0.72 + fine * 0.28 + v * 0.38 + solid * 0.45);
  float ends = ss(0.0, 0.16, u) * ss(1.0, 0.86, u);
  float inner = ss(0.02, 0.4 + torn * 0.4 - solid * 0.25, v);
  float body = head * bite * inner * ends * uFade;
  float edge = ss(0.8, 0.97, v) * ss(1.0, 0.985, v) * head * ends * uFade * (1.0 - ss(0.0, 0.7, back) * 0.65);
  float tip = exp(-sq((back - 0.05) * 11.0)) * ss(0.35, 1.0, v) * ends * uFade;
  float strands = pow(hair, 1.5) * 1.5 * (0.45 + 0.55 * v);
  vec3 c = uCol * body * (strands * (0.75 + uBody * 0.5) + solid * 0.55);
  vec3 d = c + mix(uCol, uHot, 0.55 + solid * 0.3) * edge * (0.95 + solid * 0.35) + uHot * tip * 0.75;
  return vec4(d, clamp(body * (0.45 + uBody * 0.45), 0.0, 0.9));
}

vec4 shock(vec2 vUv, float uTime, float uK, float uSeed, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);
  float n = fbm(vec2(cos(a), sin(a)) * 3.2 + uSeed + uK * 1.5);
  float R = 0.92 * uK, w = mix(0.16, 0.05, uK);
  float d = r - R + (n - 0.5) * 0.10;
  float ring = exp(-sq(d / w)) + 0.5 * exp(-sq((d + w * 2.0) / (w * 2.6))) * n;
  float dust = smoothstep(R, R * 0.45, r) * smoothstep(0.0, R * 0.7, r) * n * 0.3;
  float f = (1.0 - uK) * smoothstep(1.0, 0.86, r) * smoothstep(0.32, 0.6, n + (1.0 - uK) * 0.4);
  vec3 c = uCol * (ring + dust) + vec3(1.0, 0.92, 0.75) * pow(ring, 3.0) * 0.22;
  return vec4(c * f * 0.8, ring * f * 0.45);
}

vec4 star(vec2 vUv, float uTime, float uK, float uSeed, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p); vec2 q = abs(p);
  float len = mix(1.0, 0.45, uK);
  float w = mix(0.020, 0.006, uK);
  float fx = w / (q.y + w * 0.6) * pow(max(0.0, 1.0 - q.x / len), 2.2);
  float fy = w / (q.x + w * 0.6) * pow(max(0.0, 1.0 - q.y / len), 2.2);
  float a = atan(p.y, p.x);
  float rays = pow(vn(vec2(a * 9.0 + uSeed, uSeed)), 5.0) * pow(max(0.0, 1.0 - r / (0.45 + 0.35 * uK)), 1.6);
  float core = exp(-r * r * mix(70.0, 130.0, uK));
  float halo = exp(-r * r * 7.0) * 0.32;
  float f = pow(1.0 - uK, 1.4) * smoothstep(1.0, 0.75, r);
  float hot = fx + fy + core;
  vec3 c = uCol * (halo * 0.7 + rays * 1.5 + min(hot, 1.3) * 0.6) + vec3(1.0, 0.95, 0.82) * smoothstep(0.55, 1.8, hot) * 0.85;
  return vec4(c * f, 0.0);
}

vec4 beam(vec2 vUv, float vD, float uTime, float uK, float uThin, vec3 uCol) {
  float u = vUv.x, v = (vUv.y - 0.5) * 2.0;
  float n = fbm(vec2(u * 7.0 - uTime * 9.0, v * 2.5 + 3.0));
  float wob = (vn(vec2(u * 5.0 - uTime * 7.0, 2.0)) - 0.5) * 0.35 * (1.0 - uThin);
  float d = abs(v + wob);
  float reach = smoothstep(uK * 5.0 + 0.02, uK * 5.0 - 0.12, u);
  float tail = smoothstep(uK * 1.6 - 0.75, uK * 1.6 - 0.45, u + (n - 0.5) * 0.3);
  float core = exp(-d * d * mix(60.0, 180.0, uThin));
  float veil = exp(-d * d * 7.0) * smoothstep(0.25, 0.75, n);
  float f = reach * tail * (1.0 - smoothstep(0.6, 1.0, uK)) * smoothstep(0.0, 0.04, u) * smoothstep(1.6, 3.2, vD);
  return vec4((uCol * (veil * 1.2 + core * 0.9) + vec3(1.0) * pow(core, 1.6) * 0.9) * f, veil * f * 0.25);
}

vec4 mote(vec2 vUv, float uTime, float uLit, float uSeed, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);
  float n = fbm(vec2(cos(a), sin(a)) * 2.0 + uTime * 1.4 + uSeed);
  float core = exp(-r * r * mix(60.0, 26.0, uLit)), halo = exp(-r * r * 6.0) * (0.35 + 0.65 * n);
  float rune = exp(-sq((r - 0.52) * 16.0)) * smoothstep(0.35, 0.6, vn(vec2(a * 2.6 + uTime * 2.0, uSeed))) * uLit;
  float f = smoothstep(1.0, 0.7, r) * mix(0.32, 1.0, uLit);
  return vec4((uCol * (halo * 0.8 + rune * 0.9 + core * 0.7) + vec3(1.0) * core * uLit) * f, halo * f * 0.2);
}

vec4 spark(vec2 vQ, float vK, vec3 vC) {
  float d = exp(-vQ.x * vQ.x * 5.0) * pow(max(0.0, 1.0 - abs(vQ.y)), 1.3);
  float f = d * (1.0 - vK * vK);
  return vec4(mix(vC, vec3(1.0, 0.95, 0.82), d * d * (1.0 - vK)) * f * 1.5, 0.0);
}

vec4 ghost(vec3 vN, vec3 vV, float uA, vec3 uCol) {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float g = pow(f, 1.6) * 0.85 + 0.10; return vec4(uCol * g * uA, g * uA * 0.22);
}

vec4 overlay(vec2 vUv, float uTime, float uVig, float uBar, float uFlash, float uSpeed, float uAspect, vec3 uTint, vec3 uFlashCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p * vec2(0.86, 0.92));
  float v = smoothstep(0.42, 1.28, r) * uVig;
  vec3 c = uTint * v; float a = v * 0.88;
  float ang = atan(p.y, p.x * uAspect) * 26.0;
  float st = smoothstep(0.70, 0.92, vn(vec2(ang, uTime * 9.0))) * smoothstep(0.55, 1.25, r) * uSpeed;
  c += vec3(1.0, 0.86, 0.66) * st * 0.38;
  c += uFlashCol * uFlash * (0.35 + 0.65 * smoothstep(1.5, 0.0, r));
  float bar = step(1.0 - uBar * 0.115, abs(vUv.y - 0.5) * 2.0 * 0.5 + 0.5);
  c = mix(c, vec3(0.0), bar); a = mix(a, 1.0, bar);
  return vec4(c, a);
}

vec4 rock(vec3 vN, vec3 vV, vec3 vP, float uTime, float uSeed, vec3 uCol) {
  float n = fbm(vP.xy * 2.6 + vP.z * 1.9 + uSeed), m = fbm(vP.yz * 5.0 - vP.x * 3.0 + uSeed);
  float crack = pow(1.0 - abs(n * 2.0 - 1.0), 26.0) + 0.25 * pow(1.0 - abs(m * 2.0 - 1.0), 30.0);
  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 2.2);
  vec3 stone = vec3(0.34, 0.29, 0.40) * (0.35 + 1.1 * m) * (0.62 + 0.38 * vN.y);
  return vec4(stone + uCol * (crack * 1.5 + f * 0.9) + vec3(1.0) * pow(crack, 3.0) * 0.5, 1.0);
}

vec4 comet(vec2 vUv, float uTime, float uSeed, vec3 uCol) {
  float y = abs(vUv.y - 0.5) * 2.0, x = vUv.x;
  float n = fbm(vec2(x * 4.0 - uTime * 7.0, vUv.y * 5.0 + uSeed)), e = y + (n - 0.5) * 0.9 + x * 0.35;
  float body = smoothstep(1.0, 0.25, e) * (1.0 - x) * smoothstep(0.0, 0.05, x), hot = smoothstep(0.55, 0.0, e + x * 0.9) * (1.0 - x);
  return vec4(uCol * body * 0.9 + vec3(1.0, 0.95, 0.9) * hot * 0.7, body * 0.35);
}

vec4 hammer(vec3 vN, vec3 vV, vec3 vP, float uTime, float uK, vec3 uCol) {
  float n = fbm(vP.xy * 7.0 + vP.z * 5.0); float keep = step(uK * 1.05 - 0.05, n);
  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 1.8), edge = uK > 0.01 ? smoothstep(0.12, 0.0, n - uK) : 0.0;
  float vein = smoothstep(0.55, 0.75, fbm(vP.zy * 9.0 - uTime * 0.8));
  return vec4(uCol * (0.3 + 0.22 * vN.y + f * 1.25 + vein * 0.4) + vec3(1.0, 0.97, 0.85) * (0.1 + f * f * 0.7 + edge), 0.4) * keep;
}

vec4 smoke(vec2 vUv, float uTime, float uK, float uSeed, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);
  float n = fbm(p * 1.7 + uSeed + vec2(0.0, -uTime * 0.25)), m = fbm(p * 4.2 - uSeed + uTime * 0.12);
  float d = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * smoothstep(0.12 + uK * 0.55, 0.6 + uK * 0.35, n * 0.65 + m * 0.5);
  float a = d * smoothstep(0.0, 0.08, uK) * (1.0 - smoothstep(0.55, 1.0, uK)) * 0.72;
  vec3 c = uCol * (0.42 + 0.75 * m + 0.35 * p.y);
  return vec4(c * a, a);
}

vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
vec2 cell(vec2 p) { vec2 g = floor(p); vec2 f = fract(p); float a = 8.0; float b = 8.0;
  for (int y = -1; y <= 1; y++) { for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float d = length(o + h2(g + o) - f);
    b = d < a ? a : min(b, d); a = min(a, d); } }
  return vec2(a, b - a); }

vec4 frost(vec2 vUv, float uTime, float uK, float uSeed, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);
  float spike = 0.72 + 0.28 * fbm(vec2(cos(a), sin(a)) * 4.0 + uSeed), grow = 1.0 - pow(1.0 - clamp(uK * 3.2, 0.0, 1.0), 3.0);
  vec2 c1 = cell(p * vec2(5.0, 5.0) + uSeed), c2 = cell(p * 12.0 - uSeed);
  float line = smoothstep(0.09, 0.0, c1.y) + 0.5 * smoothstep(0.12, 0.0, c2.y), rim = exp(-sq((r - spike * grow) * 14.0));
  float in0 = smoothstep(spike * grow, spike * grow - 0.12, r) * smoothstep(1.0, 0.9, r), fade = 1.0 - smoothstep(0.6, 1.0, uK + (c1.x - 0.4) * 0.3);
  float glint = pow(max(0.0, sin(c1.x * 9.0 + uTime * 3.0 + uSeed)), 12.0) * 0.4;
  vec3 c = uCol * (line * 0.65 + 0.16 + glint) + vec3(1.0) * (line * line * 0.12 + rim * 0.4);
  return vec4(c * in0 * fade + uCol * rim * fade * 0.6 * step(r, 1.0), in0 * fade * 0.38);
}

vec4 threat(vec2 vUv, vec2 uSize, float uTime, float uOn, float uHot) {
  vec2 p = (vUv - 0.5) * uSize; float ex = uSize.x * 0.5 - abs(p.x), ez = uSize.y * 0.5 - abs(p.y);
  float n = fbm(vec2(p.x * 1.6, p.y * 1.6 - uTime * mix(0.5, 1.8, uHot)));
  float d = min(ex, ez * 0.6) + (n - 0.5) * 0.5;
  float rim = exp(-sq((d - 0.12) / 0.16)), fill = (0.22 + smoothstep(0.4, 0.75, n)) * mix(0.30, 0.6, uHot);
  float flow = pow(0.5 + 0.5 * sin(p.y * 2.6 + uTime * mix(3.0, 9.0, uHot)), 6.0) * smoothstep(0.0, 0.5, ex);
  float a = (rim * 0.9 + fill + flow * mix(0.18, 0.5, uHot)) * smoothstep(-0.05, 0.1, min(ex, ez)) * uOn;
  vec3 c = mix(vec3(0.86, 0.13, 0.07), vec3(1.0, 0.07, 0.05), uHot);
  return vec4(c * a * 0.8 + vec3(1.0, 0.6, 0.35) * pow(rim, 4.0) * uOn * 0.4, clamp(a * 0.75, 0.0, 0.85));
}

float vein(vec2 p, float w) { vec2 q = p + (vec2(vn(p * 2.3 + 3.0), vn(p * 2.3 + 11.0)) - 0.5) * 0.55; return abs(vn(q) - 0.5) / w; }

vec4 crack(vec2 vUv, vec2 uSize, float uTime, float uOn) {
  vec2 p = (vUv - 0.5) * uSize;
  float mask = smoothstep(1.0, 0.35, length(p / (uSize * 0.5)));
  float a = vein(p * vec2(1.0, 0.7) + 5.0, 0.075 * mask + 0.0001), b = vein(p * vec2(1.9, 1.4) + 21.0, 0.05 * mask + 0.0001);
  float d = min(a, b), edge = smoothstep(0.12, 0.45, mask) * uOn, hole = smoothstep(1.0, 0.7, d) * edge, lava = smoothstep(0.55, 0.0, d) * edge, glow = smoothstep(3.2, 0.6, d) * mask * uOn;
  float beat = 0.7 + 0.3 * sin(uTime * 2.2 + p.y);
  vec3 c = vec3(1.0, 0.33, 0.05) * lava * beat + vec3(1.0, 0.8, 0.4) * pow(lava, 5.0) * 0.5 + vec3(0.7, 0.16, 0.03) * glow * 0.22;
  return vec4(c, max(hole * 0.95, glow * 0.35));
}

float rg(float r, float R, float w) { float e = fwidth(r) + 0.001; return smoothstep(w + e, w - e, abs(r - R)); }

vec4 rune(vec2 vUv, vec2 uSize, float uTime, float uOn) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x), t = uTime * 0.25;
  float k = max(rg(r, 0.92, 0.022), max(rg(r, 0.70, 0.014), rg(r, 0.30, 0.016)));
  float u = (a + t) * 12.0 / 6.28318, cell = mod(floor(u), 12.0), f = fract(u) - 0.5, y = (r - 0.81) / 0.075;
  float h1 = h21(vec2(cell, 2.0)), h2 = h21(vec2(cell, 7.0)), e = fwidth(f * 0.4) * 1.5 + 0.02;
  if (abs(y) < 1.0) { float stem = smoothstep(0.07 + e, 0.07, abs(f - (h1 - 0.5) * 0.4)), arm = smoothstep(0.24, 0.10, abs(y - (h2 - 0.5) * 1.2)) * step(abs(f), 0.27); k = max(k, max(stem, arm) * 0.9); }
  float q1 = a - t, s1 = cos(floor(0.5 + q1 / 2.0944) * 2.0944 - q1) * r, q2 = q1 + 1.0472, s2 = cos(floor(0.5 + q2 / 2.0944) * 2.0944 - q2) * r;
  k = max(k, max(rg(s1, 0.345, 0.014), rg(s2, 0.345, 0.014)) * step(r, 0.71));
  float disc = smoothstep(1.0, 0.86, r), glow = disc * (0.16 + 0.34 * exp(-r * r * 3.0));
  float on = uOn * (0.85 + 0.15 * sin(uTime * 2.6));
  return vec4((vec3(0.16, 0.50, 1.0) * (k * 0.95 + glow * 0.75) + vec3(0.35, 0.45, 0.35) * k * 0.35) * on, (disc * 0.55 + k * 0.35) * on);
}

vec4 plan(vec2 vUv, vec2 uSize, float uTime, float uOn) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);
  float k = fract(uTime * 0.9), ring = exp(-sq((r - mix(0.95, 0.45, k)) / 0.05)) * (1.0 - k) + exp(-sq((r - 0.72) / 0.035)) * 0.8;
  return vec4(vec3(0.3, 1.0, 0.72) * (ring + exp(-r * r * 6.0) * 0.25) * uOn * smoothstep(1.0, 0.9, r), 0.0);
}

vec4 pour(vec2 vUv, float uTime, float uHot, vec3 uCol) {
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p); float a = atan(p.y, p.x);
  float rim = exp(-sq((r - 0.95) / 0.03)), tick = step(0.35, fract(a * 2.8648 + uTime * 0.35));
  float fill = smoothstep(1.0, 0.2, r) * 0.12 + smoothstep(0.55, 0.95, r) * step(r, 0.95) * 0.2;
  float beat = 0.8 + 0.2 * sin(uTime * 7.0);
  float g = mix(rim * 0.95 + fill, rim * tick * beat * 1.2 + fill * 0.7 * beat, uHot);
  return vec4(uCol * g * step(r, 1.0), 0.0);
}

float ln(float d, float w) { return 1.0 - smoothstep(w * 0.5 - 0.6, w * 0.5 + 0.7, abs(d)); }

vec4 stroke(vec2 vP, float vL, float uTime, float uKind, float uOn, float uShow, float uSeed, float uFade, float uW, float uFlash, vec3 uCol) {
  float x=vP.x,y=vP.y,ax=abs(x),ink=0.,hot=0.,w=uW;float px=x*vL;
  float in1=1.-smoothstep(.985,1.,ax);
  if(uKind<.5){
    float th=w*1.5*pow(max(0.,1.-x*x), .8);float rough=vn(vec2(px*.35+uSeed,2.))*th*.55;
    ink=smoothstep(-th-.7,-th+.5+rough,y)*(1.-smoothstep(th*.35-.6,th*.35+.6,y))*step(.02,th);
    ink=max(ink,ln(y+w*2.3+x*w*.8,1.)*(1.-smoothstep(.2,.62,abs(x-.2)))*.6);hot=ink*smoothstep(-th*.7,th*.4,y);
  }else if(uKind<1.5){
    float gate=step(.22,fract(px/23.+uSeed));ink=ln(y-w*1.25,1.2)*in1*.9+ln(y+w*1.25,1.2)*in1*gate*.75;
    float cell=floor(px/7.);vec2 g=vec2(fract(px/7.)-.5,y/7.);float tw=h21(vec2(cell,floor(uTime*1.4+h21(vec2(cell,uSeed))*4.)+uSeed));
    float gl=max(ln(g.x*7.,1.1)*step(abs(g.y),.3),ln((g.y-(tw-.5)*.4)*7.,1.1)*step(abs(g.x),.32))*step(.3,tw);ink=max(ink,gl*in1*step(ax,.9));
    vec2 st=vec2((ax-1.)*vL,y);float star=max(0.,1.-(abs(st.x)+abs(st.y))/(w*1.5+1.5));ink=max(ink,smoothstep(0.,.35,star));hot=gl*.7+star;
  }else if(uKind<2.5){
    float v=y-sin(px*.35+uTime*46.)*uOn*.7*(1.-x*x);ink=ln(v,.9+w*.32)*(1.-smoothstep(1.1,1.25,ax));
    ink=max(ink,ln((ax-1.)*vL+y*.45,1.6)*step(abs(y),w*1.9+1.));
    ink=max(ink,smoothstep(0.,1.,w*1.1+1.-abs(px)*.5-abs(y+w*1.4))*uOn);hot=ink*.6;
  }else{
    ink=ln(y,w*1.7+.8)*step(ax,.8);ink=max(ink,step(.7,ax)*step(ax,.8+2./vL)*step(y,w*.85)*step(-w*2.8-2.,y));
    float rv=1.-smoothstep(w*1.5+1.5,w*1.5+2.7,abs(px)+abs(y+w*.2));float cut=ln(y,1.)*step(ax,.6)*(1.-rv);ink=max(ink*(1.-cut*.7),rv);hot=rv*.8;
  }
  float draw=smoothstep(0.,.25,uShow*1.6-(x+1.25)/2.5);
  float run=exp(-sq((fract(uTime*.45+uSeed)*3.4-1.7-x)*3.2))*uOn;
  vec3 c=mix(vec3(.93,.95,1.),uCol,.35+.65*uOn);c=mix(c,vec3(1.),clamp(hot*(.25+.35*uOn)+run*.8+uFlash,0.,1.));
  float d=abs(y)/(w*2.+3.),edge=1.-smoothstep(.75,1.22,ax),dark=exp(-d*d*.9)*edge*.5,glow=exp(-d*d*.35)*edge*uOn*(.3+.25*run+uFlash);
  float a=max(ink,max(dark,glow));c=mix(mix(vec3(.02,.025,.06),uCol,clamp(glow*2.,0.,1.)),c,ink);
  a*=draw*uFade;return vec4(c,a);
}

// 引信：一條細繩，燒過的剩灰，火頭往 -x 走
vec4 wick(vec2 vP, float vL, float uTime, float uBurn, float uFade, vec3 uCol) {
	float head = 1.0 - 2.0 * uBurn;
	float px = (vP.x - head) * vL;
	float wob = (vn(vec2(vP.x * vL * 0.12, 3.0)) - 0.5) * 1.6;
	float rope = ln(vP.y - wob, 2.4) * (1.0 - smoothstep(0.99, 1.01, abs(vP.x)));
	float left = 1.0 - smoothstep(-1.0, 1.0, px);
	float flick = 0.75 + 0.25 * sin(uTime * 31.0) * sin(uTime * 17.0);
	float d = px * px + vP.y * vP.y;
	float core = exp(-d / 12.0);
	float halo = exp(-d / 150.0) * flick;
	float warm = left * exp(px / 26.0);
	vec3 c = mix(vec3(0.3, 0.27, 0.26), uCol, left);
	c = mix(c, vec3(1.0, 0.93, 0.76), clamp(core + warm * 0.6, 0.0, 1.0));
	c = mix(c, uCol, halo * (1.0 - core) * 0.6);
	float dark = exp(-vP.y * vP.y / 16.0) * (1.0 - smoothstep(0.95, 1.05, abs(vP.x))) * 0.45;
	float ink = max(rope * mix(0.5, 1.0, left), max(core, halo * 0.75));
	c = mix(vec3(0.02, 0.025, 0.06), c, clamp(ink * 1.6, 0.0, 1.0));
	return vec4(c, max(ink, dark) * uFade);
}

// 火舌：往上捲的雜訊把輪廓推歪，下寬上碎；a 只壓暗一點點，後面的東西才不會透得太假
vec4 flame(vec2 vUv, float uTime, float uSeed) {
  float t = uTime * 0.9 + uSeed;
  float x = (vUv.x - 0.5) * 2.0;
  float y = vUv.y;
  float w1 = fbm(vec2(x * 1.3 + uSeed, y * 1.6 - t * 1.5));
  float w2 = fbm(vec2(x * 3.1 - uSeed, y * 3.4 - t * 2.6 + w1));
  float bend = x + (w1 - 0.5) * 1.3 * y + (w2 - 0.5) * 0.5 * y;
  float width = 0.62 * pow(max(0.0, 1.0 - y), 0.55) * ss(-0.02, 0.16, y) + 0.001;
  float body = 1.0 - ss(0.25, 1.0, abs(bend) / width + (w2 - 0.35) * 1.5 * y);
  float tongue = ss(0.18, 0.62, w2 * 0.75 + (1.0 - y) * 0.55) * body;
  float hot = ss(0.45, 1.0, tongue) * ss(0.85, 0.1, y);
  vec3 c = mix(vec3(0.62, 0.07, 0.02), vec3(1.0, 0.36, 0.06), ss(0.1, 0.6, tongue));
  vec3 d = mix(c, vec3(1.0, 0.86, 0.5), hot * 0.85);
  return vec4(d * tongue, tongue * 0.35);
}

// 遠處的火海：貼在深淵底，只露出翻騰的亮紋
vec4 blaze(vec2 vUv, float uTime) {
  vec2 p = (vUv - 0.5) * vec2(9.0, 14.0);
  float a = fbm(p + vec2(0.0, uTime * 0.16));
  float b = fbm(p * 2.3 + vec2(a * 2.4, uTime * -0.22));
  float vein = pow(1.0 - abs(b * 2.0 - 1.0), 5.0);
  float fade = ss(0.5, 0.2, abs(vUv.x - 0.5)) * ss(0.5, 0.25, abs(vUv.y - 0.5));
  vec3 c = vec3(0.7, 0.13, 0.03) * ss(0.3, 0.8, a) * 0.7 + vec3(1.0, 0.5, 0.12) * vein;
  return vec4(c * fade, fade * 0.8);
}

// 一塊範圍的內部深度（正值在裡面）。s.x：1 環帶、2 直條、3 圓；與 src/rules/arena.ts 的 inShape 相同
float inside(vec4 s, vec2 p, vec2 boss) {
	vec2 d = p - boss;
	float r = length(d);
	float si = sin(s.y);
	float co = cos(s.y);
	float band = min(r - s.y, s.z - r);
	float along = d.x * si + d.y * co;
	float len = s.w > 0.0 ? s.w : 999.0;
	float strip = min(s.z - abs(d.x * co - d.y * si), min(along, len - along));
	float disc = s.w - length(p - vec2(s.y, s.z));
	return s.x < 0.5 ? -99.0 : (s.x < 1.5 ? band : (s.x < 2.5 ? strip : disc));
}

// 從源頭往外燒到哪：x 是燒過的地方，y 是火線。源頭是圓心，或魔王腳下
vec2 fuse(vec4 s, vec2 p, vec2 boss, float burn) {
	vec2 d = p - boss;
	float disc = length(p - vec2(s.y, s.z)) / max(s.w, 0.01);
	float band = (length(d) - s.y) / max(min(s.z, 15.0) - s.y, 0.01);
	float strip = (d.x * sin(s.y) + d.y * cos(s.y)) / (s.w > 0.0 ? s.w : 15.0);
	float t = s.x < 1.5 ? band : (s.x < 2.5 ? strip : disc);
	float on = smoothstep(0.0, 0.08, inside(s, p, boss)) * step(0.001, burn);
	return vec2(1.0 - smoothstep(burn - 0.05, burn, t), exp(-sq((t - burn) / 0.028))) * on;
}

vec4 zones(vec2 vP, vec2 uBoss, vec4 uA0, vec4 uA1, vec4 uB0, vec4 uB1, float uTime, float uOnA, float uOnB, float uHot, vec4 uBurn) {
	float n = fbm(vec2(vP.x * 1.6, vP.y * 1.6 - uTime * mix(0.4, 1.8, uHot)));
	float w = (n - 0.5) * 0.24;
	float a = max(inside(uA0, vP, uBoss), inside(uA1, vP, uBoss)) + w;
	float b = max(inside(uB0, vP, uBoss), inside(uB1, vP, uBoss)) + w;
	float ra = exp(-sq((a - 0.1) / 0.09)) * uOnA;
	float rb = exp(-sq((b - 0.1) / 0.09)) * uOnB;
	float hatch = smoothstep(0.55, 0.95, sin((vP.x + vP.y) * 5.0 - uTime * mix(0.8, 6.0, uHot)));
	float fa = smoothstep(-0.02, 0.14, a) * uOnA;
	float fb = smoothstep(-0.02, 0.14, b) * uOnB;
	float body = max(fa, fb);
	float both = min(fa, fb);
	float heat = body * (0.16 + 0.2 * smoothstep(0.4, 0.75, n) + 0.12 * hatch) * mix(1.0, 1.9, uHot) + both * 0.22;
	float rim = max(ra, rb);
	vec3 c = mix(vec3(0.86, 0.15, 0.06), vec3(1.0, 0.07, 0.04), uHot);
	vec2 q = vP + vec2(w, w) * 0.5;
	vec2 f0 = max(fuse(uA0, q, uBoss, uBurn.x), fuse(uA1, q, uBoss, uBurn.y)) * uOnA;
	vec2 f1 = max(fuse(uB0, q, uBoss, uBurn.z), fuse(uB1, q, uBoss, uBurn.w)) * uOnB;
	vec2 f = max(f0, f1);
	float ember = f.x * (0.06 + 0.16 * smoothstep(0.4, 0.8, n));
	vec3 lit = vec3(1.0, 0.22, 0.05) * ember + vec3(1.0, 0.62, 0.26) * f.y * 1.1;
	return vec4(c * (heat + rim * 0.9) + vec3(1.0, 0.6, 0.35) * pow(rim, 4.0) * 0.45 + lit, clamp(heat * 0.9 + rim * 0.5 + ember * 0.5 + f.y * 0.5, 0.0, 0.9));
}
