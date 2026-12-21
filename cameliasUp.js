(() => {
  const CONFIG = {
    layout: "garden", // "garden" = fondo | "single" = una flor
    wall: "#E4E3E0", // Fondo hueso
    shadow: "#8B8A90",
    center: "#F6C12C",
    flowerSize: 1.0,
    density: 0.9,
    seed: 7,
    depth: 1.2,
    lightAngle: 135,
    lightHeight: 50,
    radius: 0.5,
    fade: 1.0,
    bloom: 0.8,
    petalMotion: 1.0,
    idleStrokes: true,
    iridescence: 0.4,
    iridMode: "rainbow",
    iridColors: ["#F08A1A", "#A8EA00", "#5FE88A", "#EA5C7A"],
    grain: 0.5,
    veins: 1.0,
    crinkle: 1.0
  };

  const host = document.getElementById("daisy-host");
  const canvas = document.getElementById("daisy-canvas");
  if (!host || !canvas) return;
  host.style.background = CONFIG.wall;

  const QUAD_VERT = `#version 300 es
  layout(location = 0) in vec2 aPos;
  out vec2 vUv;
  void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
  }`;

  const FLOWER_COMMON = `
  uniform sampler2D tFlow;
  uniform float uAspect;
  uniform float uScroll;
  uniform float uDepth;
  uniform float uHM;
  uniform vec2 uScene;
  uniform vec3 uMenu;

  float sceneBloom(float phase) {
      float scroll = clamp((uScene.x - phase * 0.2) / 0.8, 0.0, 1.0);
      float menu = clamp((uMenu.x - phase * 0.25) / 0.75, 0.0, 1.0);
      return max(scroll, menu);
  }
  float windNow() {
      return uScene.y * (1.0 - smoothstep(0.0, 1.0, uMenu.x));
  }
  float hash11(float n) { return fract(sin(n) * 43758.5453123); }
  float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
  }
  float patchNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 flowerWind(vec4 a, vec4 d) {
      float tough = hash11(d.w * 127.1 + 1.7);
      float slow = hash11(d.w * 269.5 + 3.3);
      float keeps = hash11(d.w * 419.2 + 5.9);
      float gusts = patchNoise(a.xy * 2.2 + 11.3) * 0.65 + patchNoise(a.xy * 5.1 + 4.1) * 0.35;
      gusts = smoothstep(0.32, 0.68, gusts);
      float hit = 0.02 + 0.08 * clamp(a.x / uAspect, 0.0, 1.0) + 0.30 * gusts + 0.22 * tough;
      float strip = mix(0.02, 0.10, slow * slow);
      float cling = keeps > 0.72 ? mix(0.05, 0.12, hash11(d.w * 91.7 + 2.2)) : 0.0;
      return vec3(hit, strip, cling);
  }
  vec2 flowerCentre(vec4 a, vec4 d) {
      float y0 = fract(a.y + uScroll);
      float y = d.z < 0.5 ? y0 : (y0 > 0.5 ? y0 - 1.0 : y0 + 1.0);
      return vec2(a.x, y);
  }
  bool offScreen(vec2 c, float reach) {
      return c.y - reach > 1.0 || c.y + reach < 0.0 || c.x - reach > uAspect || c.x + reach < 0.0;
  }
  vec3 toCanvas(vec2 xy, float z, vec2 c, float R, float zBase, vec4 d) {
      vec2 ax = vec2(cos(d.x), sin(d.x));
      float qa = dot(xy, ax);
      xy -= ax * qa * (1.0 - d.y);
      z += qa * sqrt(max(1.0 - d.y * d.y, 0.0)) * 0.45;
      return vec3(c + xy * R, zBase + z * R);
  }
  float clearing(vec2 c, float R) {
      if (uMenu.y <= 0.0) return 1.0;
      float d = length(c - vec2(uAspect * 0.5, 0.5)) - R * 0.8 * smoothstep(0.0, 0.5, uMenu.y);
      float edge = (patchNoise(c * 7.0 + 3.1) - 0.5) * 0.07 + (patchNoise(c * 2.6 + 9.7) - 0.5) * 0.07;
      float r = uMenu.z * uMenu.y;
      float inside = 1.0 - smoothstep(r * 0.86, r * 1.04, d + edge * uMenu.y);
      return 1.0 - inside * smoothstep(0.0, 0.2, uMenu.y);
  }
  float raise(vec2 p, float grow) {
      float e = max(clamp(textureLod(tFlow, p / vec2(uAspect, 1.0), 0.0).a, 0.0, 1.0), grow);
      return e * e * (3.0 - 2.0 * e) * uDepth;
  }
  vec4 project(vec3 p) {
      float h = clamp(p.z / uHM, 0.0, 1.0);
      return vec4(p.x / uAspect * 2.0 - 1.0, p.y * 2.0 - 1.0, 1.0 - 2.0 * h, 1.0);
  }`;

  const PETAL_VERT = `#version 300 es
  precision highp float;
  layout(location = 0) in vec2 aGrid;
  layout(location = 1) in vec4 iA;
  layout(location = 2) in vec4 iB;
  layout(location = 3) in vec4 iC;
  layout(location = 4) in vec4 iD;

  uniform sampler2D tSpring;
  uniform float uTime;
  uniform float uBloom;
  uniform float uMotion;
  uniform float uLayer;
  uniform float uFlutter;
  ${FLOWER_COMMON}

  out vec3 vN; out float vH; out vec2 vDetail; out vec2 vAcross;
  out float vAlpha; out float vAlong; out float vBlur; out float vRing;
  out float vSeed;

  const float PI = 3.14159265359;
  const float R0 = 0.05;

  float petalWidth(float s) {
      if (iB.w > 1.5) return iB.z * (0.35 + 1.4 * smoothstep(0.82, 0.90, s) * (1.0 - smoothstep(0.96, 1.0, s)));
      float tipS = clamp((s - 0.72) / 0.28, 0.0, 1.0);
      return iB.z * mix(0.18, 1.0, smoothstep(0.0, 0.72, s)) * sqrt(max(1.0 - 0.15 * tipS * tipS, 0.0));
  }
  vec3 petalPoint(float s, float q, float curl, float side, float bud) {
      float st = step(1.5, iB.w);
      float rn = min(iB.w, 1.0);
      float lobe = 0.42 * (1.0 - sqrt(max(1.0 - 0.96 * q * q, 0.0))) + 0.035 * exp(-q * q / 0.02);
      float len = iB.y * (1.0 - pow(s, 2.5) * lobe * (1.0 - st));
      float w = petalWidth(s);
      float lat = q * w + side * s * s * len;
      float off = mix(0.035 * (1.0 - q * q), 0.0, st) + rn * rn * 0.22 + rn * 0.08 + st * 0.30
                + 0.018 * sin(q * 6.0 + iC.w * 6.2832) * smoothstep(0.55, 1.0, s) * (1.0 - st)
                + 0.03 * q * (iC.y - 0.5);
      float th = curl * s;
      float along = s * len;
      float up = 0.0;
      if (abs(curl) > 1e-3) {
          along = len * sin(th) / curl;
          up = len * (1.0 - cos(th)) / curl * 0.6;
      }
      return vec3(along - sin(th) * off, lat, up + cos(th) * off);
  }
  vec3 seat(vec3 a, vec2 dir, vec2 sdir, float mid, float flip, float size, float loft, vec2 c, vec2 travel, float zoom) {
      vec2 xy = dir * mid + (sdir * (a.x - mid) + vec2(-sdir.y, sdir.x) * (a.y * flip)) * size;
      vec3 p = toCanvas(xy, a.z + loft, c, iA.z, iA.w, iD);
      p.xy += travel;
      vec2 eye = vec2(uAspect * 0.5, 0.5);
      p.xy = eye + (p.xy - eye) * (1.0 + (zoom - 1.0) * 0.45);
      return p;
  }
  void hide() {
      vN = vec3(0.0, 0.0, 1.0);
      vH = 0.0; vDetail = vec2(0.0); vAcross = vec2(0.0);
      vAlpha = 0.0; vAlong = 0.0; vBlur = 0.0; vRing = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
  void main() {
      float s = 1.0 - pow(1.0 - aGrid.x, 1.8);
      float q = aGrid.y;
      vec2 c = flowerCentre(iA, iD);
      float R = iA.z;
      if (windNow() <= 0.0 && offScreen(c, R * 1.4)) { hide(); return; }
      vec2 asp = vec2(uAspect, 1.0);
      float bloomed = sceneBloom(iD.w);
      float grow = smoothstep(0.0, 0.6, bloomed);
      float stay = clearing(c, R);
      float openness = max(textureLod(tFlow, c / asp, 0.0).r, smoothstep(0.08, 0.92, bloomed)) * stay;
      float turn = fract(iB.x / 6.2831 + iD.w);
      float start = 0.05 * iD.w + 0.14 * turn + 0.24 * iB.w + 0.02;
      float open = smoothstep(start, start + 0.45, openness);

      vec2 dir0 = vec2(cos(iB.x), sin(iB.x));
      vec2 probe = (c + dir0 * R * 0.55) / asp;
      vec2 pull = textureLod(tSpring, probe, 0.0).xy / R * uMotion;
      float yaw = clamp(dot(pull, vec2(-dir0.y, dir0.x)), -0.75, 0.75);
      float push = clamp(dot(pull, dir0), -0.6, 0.6);

      float ph = iD.w * 6.2831 + iC.x * 9.0;
      float swayA = sin(uTime * 1.25 + ph) * uMotion;
      float swayB = sin(uTime * 0.85 + ph * 1.7) * uMotion;

      vec3 fw = flowerWind(iA, iD);
      float rank = hash21(iC.xy * 91.7 + iB.x);
      float mRank = 2.0 * rank - 1.0;
      float release = fw.x + fw.y * (0.5 + 0.5 * sign(mRank) * mRank * mRank) + 0.03 * dir0.x + 0.03;
      if (rank > 0.88) release += fw.z;
      float loose = hash21(iC.zw * 57.3 + iD.w);
      if (loose > 0.955) release = (loose - 0.955) * 2.6;
      release = clamp(release, 0.0, 0.76);
      float flight = mix(0.18, 0.24, hash21(iC.yz * 33.1 + 2.0));
      float gust = clamp((windNow() - release) / flight, 0.0, 1.0);

      float press = smoothstep(fw.x - 0.10, fw.x + 0.03, windNow()) * smoothstep(0.0, 0.04, windNow());
      float tremble = sin(uTime * (9.0 + 5.0 * iC.y) + ph * 3.0) * press * uFlutter;
      float lean = max(smoothstep(0.0, 0.3, gust), press * 0.45);
      float fly = smoothstep(0.2, 1.0, gust);

      float pick = hash21(iC.wx * 71.9 + iD.w * 3.0);
      float near = pick > 0.82 ? mix(0.35, 1.0, (pick - 0.82) / 0.18) : 0.0;
      float approach = near * smoothstep(0.0, 0.75, fly);
      float zoom = 1.0 / (1.0 - 0.75 * approach);

      float layer = gust > 0.18 ? (near > 0.0 ? 2.0 : 1.0) : 0.0;
      if (abs(uLayer - layer) > 0.5) { hide(); return; }

      float bud = iB.w > 1.5 ? 0.0 : (1.0 - open) * uBloom;
      float cup = iB.w > 1.5 ? 0.5 : 0.22 + 0.95 * iB.w * iB.w + (iC.y - 0.5) * 0.15;
      float curl = cup + bud * mix(0.9, 1.35, iC.y) - push * 1.8 + 0.07 * swayB - lean * 0.6 * dir0.x + tremble * 0.22;
      curl = clamp(curl, -0.45, 2.2);
      float side = yaw * 0.55 + 0.025 * swayA - lean * 0.7 * dir0.y + tremble * 0.3;
      float ang = iB.x + bud * 0.55 + yaw * 0.45 + 0.014 * swayA;
      vec2 dir = vec2(cos(ang), sin(ang));

      float spin = fly * (2.5 + 4.0 * iC.y) * (iC.w > 0.5 ? 1.0 : -1.0);
      vec2 sdir = vec2(cos(ang + spin), sin(ang + spin));
      vec2 across = vec2(-sdir.y, sdir.x);
      float flip = cos(fly * (3.0 + 5.0 * iC.x));
      flip = (flip < 0.0 ? -1.0 : 1.0) * max(abs(flip), 0.18);
      float size = (1.0 - 0.3 * fly * (1.0 - near)) * zoom;
      float loft = 0.07 * sin(PI * fly);
      float rootM = 0.0;
      float mid = rootM + (iB.y - rootM) * mix(1.0, 0.42, bud) * 0.5;
      vec2 travel = vec2(
          (fly * fly * (0.35 + 0.9 * iC.z) * max(uAspect, 1.0) + fly * 0.06) * (1.0 + 0.8 * approach)
              + 0.025 * sin(fly * 9.0 + ph) * fly,
          ((iC.x - 0.5) * 0.4 + 0.045 * sin(fly * 6.5 + ph * 1.7) - 0.10 * fly * (1.0 - near)) * fly);

      float ds = s > 0.5 ? -0.03 : 0.03;
      float dq = q > 0.0 ? -0.06 : 0.06;
      vec3 a0 = petalPoint(s, q, curl, side, bud);
      vec3 a1 = petalPoint(s + ds, q, curl, side, bud);
      vec3 a2 = petalPoint(s, q + dq, curl, side, bud);
      vec3 p0 = seat(a0, dir, sdir, mid, flip, size, loft, c, travel, zoom);
      vec3 p1 = seat(a1, dir, sdir, mid, flip, size, loft, c, travel, zoom);
      vec3 p2 = seat(a2, dir, sdir, mid, flip, size, loft, c, travel, zoom);

      float zs = raise(p0.xy, grow) * smoothstep(0.0, 0.7, stay) * (1.0 - smoothstep(0.86, 1.0, gust));
      vBlur = clamp(approach * 1.25, 0.0, 1.0);
      float thin = near > 0.0 ? smoothstep(0.6, 1.0, gust) : smoothstep(0.18, 0.95, gust);
      vAlpha = (1.0 - thin) / (1.0 + 0.6 * vBlur);
      vAlong = s;
      vRing = iB.w;
      vSeed = iC.x;
      if (uLayer > 0.5) vH = fly;
      p0.z = max(p0.z, 0.0) * zs;
      p1.z = max(p1.z, 0.0) * zs;
      p2.z = max(p2.z, 0.0) * zs;

      vN = cross((p1 - p0) * sign(ds), (p2 - p0) * sign(dq));
      vH = p0.z / uHM;

      float tipS = clamp((s - 0.70) / 0.30, 0.0, 1.0);
      vDetail = vec2(q, 0.11 * 0.07 / max(petalWidth(s), 0.02) * zs * (1.0 - 0.5 * tipS) * (1.0 - 0.6 * bud));
      vAcross = across;
      gl_Position = project(p0);
  }`;

  const PETAL_FRAG = `#version 300 es
  precision highp float;
  in vec3 vN; in float vH; in vec2 vDetail; in vec2 vAcross; in float vAlong; in float vRing;
  uniform float uVein; uniform float uCrinkle; in float vSeed;
  out vec4 outColor;
  float h21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
  }
  float vn(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
                 mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
      vec3 n = normalize(vN);
      if (n.z < 0.0) n = -n;
      float q = vDetail.x;
      float slope = vDetail.y * (2.0 * q / 0.03) * exp(-q * q / 0.03);
      float fq = fwidth(q);
      float veinAA = 1.0 - smoothstep(0.35, 0.9, fq * 18.0);
      float veinFade = smoothstep(0.10, 0.35, vAlong) * (1.0 - smoothstep(0.88, 1.0, vAlong));
      float vein = cos(q * 18.0 + vAlong * 1.5) + 0.5 * cos(q * 31.0 + 2.0);
      float heartW = min(vRing, 1.0) * min(vRing, 1.0);
      slope += vDetail.y * 4.0 * uVein * mix(1.0, 0.35, heartW) * veinAA * veinFade * vein;
      n = normalize(vec3(n.xy - vAcross * slope, n.z));
      float seed = vAcross.x * 7.13 + vAcross.y * 3.77;
      vec2 cp = vec2(q * 3.5 + seed * 5.0, vAlong * 6.0 + seed * 3.0);
      float e = 0.35;
      float c0 = vn(cp);
      vec2 g = vec2(vn(cp + vec2(e, 0.0)) - c0, vn(cp + vec2(0.0, e)) - c0) / e;
      vec2 axis = vec2(vAcross.y, -vAcross.x);
      float crAA = 1.0 - smoothstep(0.3, 0.8, fq * 7.0);
      float vis = smoothstep(0.0, 0.012, vDetail.y);
      n = normalize(vec3(n.xy + (vAcross * g.x + axis * g.y) * 0.06 * uCrinkle * mix(1.0, 2.2, heartW) * crAA * vis, n.z));
      // Mantiene tint = 0.0 para los petalos (relieve hueso puro)
      outColor = vec4(n.xy * 0.5 + 0.5, vH, 0.0);
  }`;

  const AIR_FRAG = `#version 300 es
  precision highp float;
  in vec3 vN; in float vH; in vec2 vDetail; in vec2 vAcross;
  in float vAlpha; in float vAlong; in float vBlur;
  out vec4 outColor;
  uniform vec3 uWall; uniform vec3 uShadow; uniform vec3 uLight;
  void main() {
      vec3 n = normalize(vN);
      if (n.z < 0.0) n = -n;
      float q = vDetail.x;
      float slope = vDetail.y * (2.0 * q / 0.03) * exp(-q * q / 0.03) * (1.0 - vBlur);
      n = normalize(vec3(n.xy - vAcross * slope, n.z));
      float ndl = max(dot(n, uLight) + 0.22, 0.0) / (uLight.z + 0.22);
      float lit = 0.55 + 0.45 * ndl;
      lit = mix(lit, 0.94, vBlur * 0.8);
      float soft = max(vBlur, 0.03);
      float edge = (1.0 - smoothstep(1.0 - min(soft * 1.15, 0.98), 1.0, abs(q)))
          * smoothstep(0.0, soft * 0.5, vAlong)
          * (1.0 - smoothstep(1.0 - soft * 0.5, 1.0, vAlong));
      lit *= mix(0.84, 1.0, smoothstep(0.0, 0.45, vH));
      vec3 col = mix(uShadow, uWall, pow(min(lit, 1.0), 0.9));
      col += (vec3(1.0) - uWall) * (1.0 - exp(-max(lit - 1.0, 0.0) * 2.6));
      float alpha = vAlpha * edge;
      outColor = vec4(col * alpha, alpha);
  }`;

  const DISC_VERT = `#version 300 es
  precision highp float;
  layout(location = 0) in vec2 aPolar;
  layout(location = 1) in vec4 iA;
  layout(location = 2) in vec4 iB;
  layout(location = 4) in vec4 iD;
  ${FLOWER_COMMON}
  out vec2 vL; out float vH; out vec4 vP; out float vScale; out float vTint;
  void main() {
      vec2 c = flowerCentre(iA, iD);
      float R = iA.z;
      if (offScreen(c, R * 0.5 + 0.05)) {
          vL = vec2(0.0); vH = 0.0; vP = vec4(0.0); vScale = 0.0; vTint = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;
      }
      float bloomed = sceneBloom(iD.w);
      float grow = smoothstep(0.0, 0.6, bloomed);
      vec3 fw = flowerWind(iA, iD);
      float stripped = min(fw.x + fw.y + fw.z + 0.08, 0.80);
      float gone = smoothstep(stripped, stripped + 0.18, windNow());
      float rc = iB.x * (1.0 - 0.4 * gone);
      float rn = aPolar.x;
      vec2 l = vec2(cos(aPolar.y), sin(aPolar.y)) * rn;
      float dome = sqrt(max(1.0 - rn * rn, 0.0));
      float z = 0.095 + rc * 0.55 * dome - 0.028 * exp(-rn * rn / 0.07);
      vec3 p = toCanvas(l * rc, z, c, R, iA.w, iD);
      p.x += gone * gone * 0.04;
      float stay = clearing(c, R);
      float zs = raise(p.xy, grow) * smoothstep(0.0, 0.7, stay) * (1.0 - gone);
      p.z *= zs;
      vTint = smoothstep(0.8, 1.0, bloomed) * smoothstep(0.3, 0.8, stay);
      vL = l; vH = p.z / uHM; vP = vec4(rc, iB.y, iB.z, zs); vScale = R;
      gl_Position = project(p);
  }`;

  const DISC_FRAG = `#version 300 es
  precision highp float;
  in vec2 vL; in float vH; in vec4 vP; in float vScale; in float vTint;
  out vec4 outColor;
  uniform float uHM; uniform float uResY;
  const float PI = 3.14159265359;
  void main() {
      float rc = vP.x; float zs = vP.w;
      float rr = min(length(vL), 0.999);
      vec2 rdir = vL / max(rr, 1e-4);
      float dome = sqrt(1.0 - rr * rr);
      float dz = -0.55 * rr / max(dome, 0.22) + 0.028 * (2.0 * rr / 0.07) * exp(-rr * rr / 0.07) / rc;
      float count = vP.z;
      float spacing = rc * sqrt(PI / count);
      float sI = rr * rr * count;
      float th = atan(vL.y, vL.x) + vP.y;
      float b = (0.5 + 0.5 * cos(13.0 * th + 0.21639 * sI))
              * (0.5 + 0.5 * cos(21.0 * th - 0.13376 * sI));
      float bump = b * 0.30 * spacing * smoothstep(0.0, 0.3, rr) * pow(dome, 0.35);
      vec2 gb = vec2(dFdx(bump), dFdy(bump)) * uResY * vScale;
      vec3 n = normalize(vec3(-(rdir * dz + gb) * zs, 1.0));
      outColor = vec4(n.xy * 0.5 + 0.5, vH + bump * vScale * zs / uHM, vTint);
  }`;

  const FLOW_FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler2D tMap; uniform float uFalloff; uniform float uDissipation;
  uniform float uDeltaMult; uniform float uOffset; uniform float uAspect;
  uniform float uTime; uniform float uFloor; uniform float uPreset;
  uniform vec2 uRates; uniform vec4 uMouse; uniform vec2 uStamp; uniform vec3 uGhost;
  float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
      return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.1 + 3.3) * 0.15;
  }
  float segDist(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
      return length(pa - ba * h);
  }
  void main() {
      vec2 asp = vec2(uAspect, 1.0);
      vec2 pn = vUv * asp;
      if (uPreset > 0.5) {
          float m = 1.0;
          if (uPreset < 1.5) {
              float d = length((vUv - 0.5) * asp);
              m = smoothstep(0.44, 0.14, d + (fbm(pn * 5.0) - 0.5) * 0.22);
          }
          outColor = vec4(m, 0.0, 0.0, m); return;
      }
      vec2 uv = vec2(vUv.x, vUv.y + uOffset);
      vec4 data = texture(tMap, uv);
      if (uv.y < 0.0 || uv.y > 1.0) data = vec4(0.0);
      float openness = data.r;
      float friction = 1.0 / uDissipation - 1.0;
      data.ba *= 1.0 / (1.0 + uDeltaMult * friction);
      data.ba = max(data.ba - uFloor, vec2(0.0));
      float sparse = smoothstep(0.38, 0.70, fbm(pn * 3.2 + uTime * 0.035));
      float dense = smoothstep(0.30, 0.66, fbm(pn * 6.0 + 11.0 + uTime * 0.05));
      float d = segDist(pn, uMouse.zw * asp, uMouse.xy * asp) * mix(1.3, 0.82, dense);
      float dome = smoothstep(uFalloff, uFalloff * 0.4, d) * uStamp.y;
      data.a += max(dome - data.a, 0.0) * min(1.0, 0.30 * uDeltaMult);
      data.b += uStamp.x * smoothstep(uFalloff, 0.0, d) * uStamp.y * uDeltaMult;
      float d2 = length(pn - uGhost.xy * asp) * mix(1.5, 0.8, sparse);
      float domeG = smoothstep(uFalloff, uFalloff * 0.4, d2) * uGhost.z;
      data.a += max(domeG - data.a, 0.0) * min(1.0, 0.45 * uDeltaMult);
      data.b += domeG * 0.6 * uDeltaMult;
      data.ba = clamp(data.ba, 0.0, 1.0);
      float target = clamp(data.a * 1.25, 0.0, 1.0);
      float diff = target - openness;
      float rate = (diff > 0.0 ? uRates.x : uRates.y) * uDeltaMult;
      openness += sign(diff) * min(abs(diff), max(abs(diff) * rate, uFloor * 2.0));
      outColor = vec4(clamp(openness, 0.0, 1.0), 0.0, data.b, data.a);
  }`;

  const SPRING_FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler
