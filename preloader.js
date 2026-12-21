(() => {
  // true = sale una sola vez por sesión. Ponlo en false mientras haces pruebas.
  const SOLO_UNA_VEZ = true;
  const DURACION_MINIMA = 2800; // ms del 0 al 100
  const DURACION_MAXIMA = 8000; // ms: no espera la carga más que esto
  const COLOR = "#5E6623";
  const LOGO = "https://static.wixstatic.com/shapes/f0324d_6af8706068ab4f228ed716fcdf535918.svg";

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (SOLO_UNA_VEZ) {
    try {
      if (sessionStorage.getItem("bloomelIntroShown")) return;
      sessionStorage.setItem("bloomelIntroShown", "true");
    } catch {}
  }

  // Modelo de la camelia (cameliasUpdate.js), en modo de una sola flor
  const CONFIG = {
    layout: "single", // "garden" = fondo | "single" = una flor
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
    idleStrokes: false,
    iridescence: 0.4,
    iridMode: "rainbow",
    iridColors: ["#F08A1A", "#A8EA00", "#5FE88A", "#EA5C7A"],
    grain: 0.5,
    veins: 1.0,
    crinkle: 1.0
  };

  const fuente = document.createElement("link");
  fuente.rel = "stylesheet";
  fuente.href = "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400&display=swap";
  const style = document.createElement("style");
  style.textContent = `
    #bl-pre { position: fixed; inset: 0; z-index: 999999; background: ${CONFIG.wall}; transition: opacity .9s ease; }
    #bl-pre.fuera { opacity: 0; pointer-events: none; }
    #bl-host, #bl-flor { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    #bl-logo, #bl-num { position: absolute; left: 50%; transform: translateX(-50%); }
    #bl-logo { bottom: calc(50% + var(--r) + 20px); width: min(86vw, 540px); height: min(220px, calc(50% - var(--r) - 40px));
      opacity: 0; transition: opacity .6s ease; }
    #bl-logo.listo { opacity: 1; }
    #bl-logo img { width: 100%; height: 100%; object-fit: contain; object-position: center bottom; display: block; }
    #bl-num { top: calc(50% + var(--r) + 12px); font: 400 72px/1 "Playfair Display", Georgia, serif;
      font-variant-numeric: lining-nums tabular-nums; color: ${COLOR}; white-space: nowrap; }
  `;
  document.head.append(fuente, style);

  // Ids propios: no chocan con #daisy-host / #daisy-canvas del fondo
  const pre = document.createElement("div");
  pre.id = "bl-pre";
  pre.innerHTML = `
    <div id="bl-host"><canvas id="bl-flor" aria-hidden="true"></canvas></div>
    <div id="bl-logo" role="img" aria-label="Bloomel"></div>
    <div id="bl-num" role="progressbar" aria-label="Cargando" aria-valuemin="0" aria-valuemax="100">0%</div>
  `;
  document.body.appendChild(pre);
  const overflowPrevio = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";

  // Pinta el logo del color de marca usando el SVG como máscara.
  // Si no se puede descargar así, se muestra el archivo original.
  const logo = pre.querySelector("#bl-logo");
  fetch(LOGO)
    .then(r => r.ok ? r.text() : Promise.reject())
    .then(svg => {
      const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
      for (const k of ["-webkit-mask", "mask"]) logo.style.setProperty(k, url + " center bottom / contain no-repeat");
      logo.style.backgroundColor = COLOR;
    })
    .catch(() => {
      const img = new Image();
      img.src = LOGO; img.alt = "";
      logo.appendChild(img);
    })
    .finally(() => logo.classList.add("listo"));

  function medir() { // mismo radio que la flor, para ubicar logo y número
    const w = pre.clientWidth, h = pre.clientHeight;
    pre.style.setProperty("--r", Math.min(0.21, 0.36 * w / h) * h + "px");
  }
  medir();
  window.addEventListener("resize", medir);

  function crearFlor() {
  const host = pre.querySelector("#bl-host");
  const canvas = pre.querySelector("#bl-flor");
  // Si el navegador pierde WebGL, se oculta el canvas en vez de verse negro
  canvas.addEventListener("webglcontextlost", () => { canvas.style.visibility = "hidden"; });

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
  uniform float uBuild;
  float grown = 1.0;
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
      vec2 xy = (dir * mid + (sdir * (a.x - mid) + vec2(-sdir.y, sdir.x) * (a.y * flip)) * size) * grown;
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
      // 43 pétalos (0-85%) y luego el centro (75-100%)
      float id = float(gl_InstanceID);
      float t0 = id < 43.0 ? id / 43.0 * 0.75 : 0.75 + (id - 43.0) / 46.0 * 0.15;
      float g = clamp((uBuild - t0) / 0.1, 0.0, 1.0);
      if (g <= 0.0) { hide(); return; }
      grown = g * g * (3.0 - 2.0 * g);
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
  uniform sampler2D tPrev; uniform float uFalloff; uniform float uDeltaMult;
  uniform float uOffset; uniform float uAspect; uniform vec4 uMouse;
  uniform vec3 uVel; uniform vec3 uGhost; uniform vec2 uGhostVel;
  float segDist(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
      return length(pa - ba * h);
  }
  void main() {
      vec2 asp = vec2(uAspect, 1.0);
      vec2 pn = vUv * asp;
      vec2 uv = vec2(vUv.x, vUv.y + uOffset);
      vec4 st = texture(tPrev, uv);
      if (uv.y < 0.0 || uv.y > 1.0) st = vec4(0.0);
      float grip = smoothstep(uFalloff, 0.0, segDist(pn, uMouse.zw * asp, uMouse.xy * asp)) * uVel.z;
      float gripGhost = smoothstep(uFalloff, 0.0, length(pn - uGhost.xy * asp)) * uGhost.z;
      vec2 drive = uVel.xy * grip * 0.16 + uGhostVel * gripGhost * 0.10;
      vec2 d = st.xy; vec2 v = st.zw;
      vec2 acc = drive - 0.050 * d - 0.105 * v;
      v += acc * uDeltaMult; d += v * uDeltaMult;
      outColor = vec4(clamp(d, -0.09, 0.09), clamp(v, -0.05, 0.05));
  }`;

  const COMPOSITE_FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler2D tFlow; uniform sampler2D tG; uniform sampler2D tAir;
  uniform float uAirOn; uniform vec2 uRes; uniform float uDpr; uniform float uScroll;
  uniform float uIrid; uniform float uIridCount; uniform vec3 uIridColors[4];
  uniform vec3 uIridMean; uniform float uSceneOn; uniform vec4 uCenter;
  uniform float uGrain; uniform float uHM; uniform float uUnit;
  uniform vec3 uWall; uniform vec3 uShadow; uniform vec3 uLight;
  const float TAU = 6.28318530718;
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
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  vec3 rgb2hsv(vec3 c) {
      vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
      vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
      vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
      float d = q.x - min(q.w, q.y); float e = 1.0e-10;
      return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
  }
  vec3 hsv2rgb(vec3 c) {
      vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
      vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
      return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }
  float heightAt(vec2 uv) { return textureLod(tG, uv, 0.0).b * uHM; }
  void main() {
      vec2 asp = vec2(uRes.x / uRes.y, 1.0);
      vec4 flow = texture(tFlow, vUv);
      float e = clamp(flow.a, 0.0, 1.0);
      float lit = 1.0; float tint = 0.0; vec3 n = vec3(0.0, 0.0, 1.0);
      if (e > 0.002 || uSceneOn > 0.5) {
          vec4 g = texture(tG, vUv);
          tint = g.a;
          n.xy = g.rg * 2.0 - 1.0;
          n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.0));
          float h0 = g.b * uHM;
          float jit = ign(gl_FragCoord.xy);
          float ndl = max(dot(n, uLight) + 0.22, 0.0) / (uLight.z + 0.22);
          float baseAz = atan(uLight.y, uLight.x);
          float slope = uLight.z / length(uLight.xy);
          float maxT = min(max(uHM - h0, 0.0) / slope, 0.075 * uUnit);
          float shSum = 0.0;
          for (int k = 0; k < SH_K; k++) {
              float az = baseAz + (float(k) - 0.5 * float(SH_K - 1) + (jit - 0.5)) * 0.44;
              vec2 ld = vec2(cos(az), sin(az));
              float jk = fract(jit + float(k) * 0.618);
              float s = 1.0;
              for (int i = 0; i < SH_N; i++) {
                  float f = (float(i) + 0.35 + jk * 0.65) / float(SH_N);
                  float tt = maxT * f * (0.35 + 0.65 * f) + 0.0015 * uUnit;
                  float hr = h0 + slope * tt;
                  float hs = heightAt(vUv + ld * tt / asp);
                  s = min(s, mix(3.5, 1.5, f) * (hr - hs) / max(slope * tt, 0.004 * uUnit) + 0.5 + 0.35 * f);
              }
              shSum += clamp(s, 0.0, 1.0);
          }
          float lightShare = shSum / float(SH_K);
          float occ = 0.0;
          for (int d = 0; d < AO_D; d++) {
              float a = (float(d) + jit) * TAU / float(AO_D);
              vec2 dir = vec2(cos(a), sin(a));
              for (int j = 0; j < 2; j++) {
                  float rad = (j == 0 ? 0.006 : 0.02) * uUnit;
                  float hs = heightAt(vUv + dir * rad / asp);
                  occ += clamp((hs - h0) / rad * 1.3 - 0.06, 0.0, 1.0) * (j == 0 ? 0.6 : 0.4);
              }
          }
          float ao = 1.0 - clamp(occ / float(AO_D) * 1.25, 0.0, 1.0);
          const float AMBIENT = 0.55;
          lit = AMBIENT * ao + (1.0 - AMBIENT) * ndl * lightShare * mix(1.0, ao, 0.5);
      }
      if (uAirOn > 0.5) {
          vec2 towards = normalize(uLight.xy);
          vec2 sideways = vec2(-towards.y, towards.x);
          float reach = 0.02 * uUnit * clamp(length(uLight.xy) / max(uLight.z, 0.05), 0.5, 2.2);
          float jitter = ign(gl_FragCoord.xy);
          float shade = 0.0;
          for (int i = 0; i < 6; i++) {
              float f = (float(i) + jitter) / 6.0;
              vec2 o = towards * reach * (0.45 + 1.1 * f) + sideways * reach * 0.5 * (fract(f * 3.7 + jitter) - 0.5);
              shade += textureLod(tAir, vUv + o / asp, 0.0).a;
          }
          lit *= 1.0 - 0.42 * shade / 6.0;
      }
      vec3 col = mix(uShadow, uWall, pow(min(lit, 1.0), 0.9));
      col += (vec3(1.0) - uWall) * (1.0 - exp(-max(lit - 1.0, 0.0) * 2.6));
      if (tint > 0.001) {
          vec3 deep = uCenter.rgb * mix(uShadow / max(uWall, vec3(0.05)), vec3(0.62), 0.5);
          vec3 centre = mix(deep, uCenter.rgb, pow(min(lit, 1.0), 0.9));
          centre += (vec3(1.0) - uCenter.rgb) * 0.35 * (1.0 - exp(-max(lit - 1.0, 0.0) * 2.6));
          col = mix(col, centre, tint * uCenter.a);
      }
      if (uIrid > 0.001 && e > 0.002) {
          float steep = smoothstep(0.92, 0.35, n.z);
          float dark = smoothstep(0.80, 0.40, lit) * 0.2;
          float mask = max(steep, dark) * smoothstep(0.1, 0.9, e);
          float activity = smoothstep(0.0, 0.7, flow.b);
          vec3 fringe;
          if (uIridCount < 0.5) {
              vec3 nv = normalize(vec3(n.xy, n.z * 2.0));
              vec3 hsv = rgb2hsv(nv * 0.5 + 0.5);
              hsv.x = fract(hsv.x - 0.52);
              hsv.y = min(hsv.y * 1.5, 1.0);
              fringe = hsv2rgb(hsv);
          } else {
              int count = int(uIridCount + 0.5);
              float t = fract(atan(n.y, n.x + 1e-6) / TAU + 0.5) * uIridCount;
              int i0 = int(floor(t));
              if (i0 >= count) i0 = 0;
              int i1 = i0 + 1 >= count ? 0 : i0 + 1;
              float f = fract(t);
              fringe = mix(uIridColors[i0], uIridColors[i1], f * f * (3.0 - 2.0 * f));
              fringe = mix(uIridMean, fringe, smoothstep(0.03, 0.25, length(n.xy)));
          }
          col = mix(col, fringe, mask * activity * uIrid * 0.75);
      }
      if (uAirOn > 0.5) {
          vec4 air = texture(tAir, vUv);
          col = col * (1.0 - air.a) + air.rgb;
      }
      vec2 lamp = vec2(0.5) + normalize(uLight.xy) * 0.75;
      float fall = length((vUv - lamp) * asp) / length(asp);
      col *= 1.0 - 0.11 * smoothstep(0.1, 1.3, fall);
      vec2 gp = (gl_FragCoord.xy - vec2(0.0, uScroll * uRes.y)) / uDpr;
      float speck = vnoise(gp * 1.15) * 0.6 + vnoise(gp * 0.37 + 5.0) * 0.4;
      float mott = vnoise(gp * 0.021 + 13.0) * 0.6 + vnoise(gp * 0.006) * 0.4;
      col *= 1.0 - uGrain * (0.075 * (speck - 0.5) + 0.06 * (mott - 0.5));
      col += (hash21(gl_FragCoord.xy + 0.5) - 0.5) / 255.0;
      outColor = vec4(col, 1.0);
  }`;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const layoutUnit = (aspect) => Math.min(1, Math.max(0.3, aspect * 0.9));

  function plantGarden(aspect, pixelHeight, opts) {
    const unit = layoutUnit(aspect);
    const size = Math.max(0.3, opts.flowerSize) * unit;
    const dens = Math.min(1, Math.max(0, opts.density));
    const single = opts.layout === "single";
    const rowsBase = [5.2, 3.7, 2.6];
    const radiusFactor = [0.64, 0.6, 0.57];
    const presence = [0.25 + 0.75 * dens, 0.1 + 0.8 * dens, 0.85 * dens];
    const zRange = [[0.003, 0.008], [0.018, 0.026], [0.04, 0.052]];
    const layers = [];
    for (let l = 0; l < 3; l++) {
      const ny = Math.max(1, Math.round(rowsBase[l] / size));
      const nx = Math.max(1, Math.round(ny * aspect));
      const cw = aspect / nx, ch = 1 / ny;
      const list = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const seed = ((Math.round(opts.seed) + 224) * 7919 + l * 104729 + j * 1299709 + i * 15485863) | 0;
          const rnd = mulberry32(seed);
          const present = rnd() <= presence[l];
          const stagger = (j % 2) * 0.5;
          const x = (i + 0.5 + stagger + (rnd() - 0.5) * 0.5) * cw;
          const y = (j + 0.5 + (rnd() - 0.5) * 0.5) * ch;
          const R = Math.min(cw, ch) * radiusFactor[l] * (0.78 + 0.34 * rnd());
          list.push({
            x: ((x % aspect) + aspect) % aspect, y, R,
            z: (zRange[l][0] + (zRange[l][1] - zRange[l][0]) * rnd()) * unit,
            rot: rnd() * Math.PI * 2, petals: Math.round(9 + 4 * rnd()),
            tilt: rnd() * Math.PI * 2, squash: 0.8 + 0.2 * rnd(),
            disc: 0.19 + 0.06 * rnd(), phase: rnd(), seed, keep: present
          });
        }
      }
      layers.push(single ? [] : list);
    }
    if (single) layers[2] = [{ x: aspect / 2, y: 0.5, R: Math.min(0.21, 0.36 * aspect), z: 0.01, rot: 0.3, tilt: 0, squash: 1, phase: 0.5, seed: 991, keep: true }];
    const wrap = (d, p) => d - p * Math.round(d / p);
    const covered = (f, upper) => upper.some(u => {
      if (!u.keep) return false;
      const dx = wrap(f.x - u.x, aspect), dy = wrap(f.y - u.y, 1);
      return Math.sqrt(dx * dx + dy * dy) < u.R * 0.95 + f.R * 0.22;
    });
    for (const f of layers[1]) if (f.keep && covered(f, layers[2])) f.keep = false;
    for (const f of layers[0]) if (f.keep && (covered(f, layers[2]) || covered(f, layers[1]))) f.keep = false;

    const petals = [], discs = [];
    for (const list of layers) {
      for (const f of list) {
        if (!f.keep) continue;
        const xs = [f.x];
        if (!single && f.x < f.R * 1.1) xs.push(f.x + aspect);
        if (!single && f.x > aspect - f.R * 1.1) xs.push(f.x - aspect);
        const rnd = mulberry32(f.seed ^ 0x5bd1e995);
        // Camelia: anillos concentricos [petalos, largo, ancho, profundidad]
        const RINGS = [[9, 1.00, 0.36, 0.0], [8, 0.88, 0.34, 0.14], [8, 0.75, 0.29, 0.28], [7, 0.62, 0.25, 0.42], [6, 0.49, 0.20, 0.58], [5, 0.37, 0.16, 0.74], [4, 0.27, 0.12, 0.88]];
        const perPetal = [];
        let turn = f.rot;
        for (const [n, L, W, rn] of RINGS) {
          turn += Math.PI / n + (rnd() - 0.5) * 0.4;
          for (let k = 0; k < n; k++) {
            const r = [rnd(), rnd(), rnd(), rnd()];
            const angle = turn + ((k + (r[0] - 0.5) * 0.25) * Math.PI * 2) / n;
            perPetal.push([angle, L * (0.94 + 0.1 * r[1]), W * (0.92 + 0.16 * r[2]), rn, r[0], r[1], r[2], r[3]]);
          }
        }
        // estambres
        for (let i = 0; i < 46; i++) {
          const r = [rnd(), rnd(), rnd(), rnd()];
          perPetal.push([i * 2.399963, 0.07 + 0.15 * Math.sqrt((i + 0.5) / 46), 0.010, 2, r[0], r[1], r[2], r[3]]);
        }
        for (const x of xs) {
          for (let dup = 0; dup < 1; dup++) {
            for (const p of perPetal) petals.push(x, f.y, f.R, f.z, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], f.tilt, f.squash, dup, f.phase);
          }
        }
      }
    }
    return { petals: new Float32Array(petals), petalCount: petals.length / 16, discs: new Float32Array(discs), discCount: discs.length / 16 };
  }

  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
  if (!gl) return null;

  const opts = CONFIG;
  const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FLOW_SIZE = 256, SPRING_SIZE = 128, PETAL_ROWS = coarse ? 12 : 16, PETAL_COLS = coarse ? 10 : 16, DISC_RINGS = 6, DISC_SEGMENTS = 28;

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = (v, f) => {
    const p = gl.createProgram(), vs = shader(gl.VERTEX_SHADER, v), fs = shader(gl.FRAGMENT_SHADER, f);
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    const cache = {};
    return { p, vs, fs, u: n => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n))) };
  };
  const tex = (w, h, filter, internal = gl.RGBA8, type = gl.UNSIGNED_BYTE, data = null) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const bindTex = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
  const clearTarget = (fb, t) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  };

  function instanceAttribs(buf, locs) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (const l of locs) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 64, (l - 1) * 16); gl.vertexAttribDivisor(l, 1); }
  }

  const quadVao = gl.createVertexArray();
  gl.bindVertexArray(quadVao);
  const quadVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const pv = [], pi = [];
  for (let r = 0; r <= PETAL_ROWS; r++) for (let c = 0; c <= PETAL_COLS; c++) pv.push(r / PETAL_ROWS, (c / PETAL_COLS) * 2 - 1);
  for (let r = 0; r < PETAL_ROWS; r++) for (let c = 0; c < PETAL_COLS; c++) {
    const a = r * (PETAL_COLS + 1) + c, b = a + PETAL_COLS + 1;
    pi.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const petalVao = gl.createVertexArray();
  gl.bindVertexArray(petalVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pv), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(pi), gl.STATIC_DRAW);
  const petalInstances = gl.createBuffer();
  instanceAttribs(petalInstances, [1, 2, 3, 4]);

  const dv = [0, 0], di = [];
  for (let r = 1; r <= DISC_RINGS; r++) {
    const rad = Math.sin((r / DISC_RINGS) * Math.PI / 2);
    for (let s = 0; s < DISC_SEGMENTS; s++) dv.push(rad, (s / DISC_SEGMENTS) * Math.PI * 2);
  }
  for (let s = 0; s < DISC_SEGMENTS; s++) di.push(0, 1 + s, 1 + ((s + 1) % DISC_SEGMENTS));
  for (let r = 1; r < DISC_RINGS; r++) for (let s = 0; s < DISC_SEGMENTS; s++) {
    const a = 1 + (r - 1) * DISC_SEGMENTS + s, a2 = 1 + (r - 1) * DISC_SEGMENTS + ((s + 1) % DISC_SEGMENTS);
    const b = a + DISC_SEGMENTS, b2 = a2 + DISC_SEGMENTS;
    di.push(a, b, a2, a2, b, b2);
  }
  const discVao = gl.createVertexArray();
  gl.bindVertexArray(discVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dv), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(di), gl.STATIC_DRAW);
  const discInstances = gl.createBuffer();
  instanceAttribs(discInstances, [1, 2, 4]);
  gl.bindVertexArray(null);

  const fbo = gl.createFramebuffer();
  const zero = tex(1, 1, gl.NEAREST, gl.RGBA8, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  let floatTargets = false;
  if (gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")) {
    const t = tex(4, 4, gl.LINEAR, gl.RGBA16F, gl.HALF_FLOAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    floatTargets = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(t);
  }
  const flowTex = [0, 1].map(() => floatTargets ? tex(FLOW_SIZE, FLOW_SIZE, gl.LINEAR, gl.RGBA16F, gl.HALF_FLOAT) : tex(FLOW_SIZE, FLOW_SIZE, gl.LINEAR));
  flowTex.forEach(t => clearTarget(fbo, t));
  const springTex = floatTargets ? [0, 1].map(() => tex(SPRING_SIZE, SPRING_SIZE, gl.LINEAR, gl.RGBA16F, gl.HALF_FLOAT)) : [];
  springTex.forEach(t => clearTarget(fbo, t));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);

  const progPetal = program(PETAL_VERT, PETAL_FRAG);
  const progDisc = program(DISC_VERT, DISC_FRAG);
  const progFlow = program(QUAD_VERT, FLOW_FRAG);
  const progSpring = program(QUAD_VERT, SPRING_FRAG);
  const QUAL = coarse ? "#define SH_K 2\n#define SH_N 7\n#define AO_D 6\n" : "#define SH_K 3\n#define SH_N 8\n#define AO_D 8\n";
  const progComposite = program(QUAD_VERT, COMPOSITE_FRAG.replace("precision highp float;", "precision highp float;\n" + QUAL));
  if (![progPetal, progDisc, progFlow, progSpring, progComposite].every(x => gl.getProgramParameter(x.p, gl.LINK_STATUS))) return null;

  let gFbo = null, gColor = null, gDepth = null, gResolveFbo = null, gTex = null, gW = 0, gH = 0, gFloat = false;
  let petalCount = 0, discCount = 0, layoutAspect = 0, layoutWidth = 0, cssW = 0, cssH = 0, dpr = 1, quality = 1;
  let flowRead = 0, springRead = 0;

  function sizeGBuffer(w, h) {
    if (w === gW && h === gH && gFbo) return;
    if (gFbo) gl.deleteFramebuffer(gFbo);
    if (gResolveFbo) gl.deleteFramebuffer(gResolveFbo);
    if (gColor) gl.deleteRenderbuffer(gColor);
    if (gDepth) gl.deleteRenderbuffer(gDepth);
    if (gTex) gl.deleteTexture(gTex);
    gW = w; gH = h;
    const wanted = dpr >= 1.5 || coarse ? 2 : 4;
    let format = gl.RGBA8, samples = Math.min(wanted, gl.getParameter(gl.MAX_SAMPLES));
    if (floatTargets) {
      const sup = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
      const best = sup ? Array.from(sup).filter(n => n <= wanted).sort((a, b) => b - a)[0] : 0;
      if (best && best >= 2) { format = gl.RGBA16F; samples = best; }
    }
    gFloat = format === gl.RGBA16F;
    gFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, gFbo);
    gColor = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, gColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, gColor);
    gDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, gDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, gDepth);
    gTex = gFloat ? tex(w, h, gl.LINEAR, gl.RGBA16F, gl.HALF_FLOAT) : tex(w, h, gl.LINEAR);
    gResolveFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, gResolveFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  const fullDpr = (w, h) => Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((coarse ? 2.2e6 : 3.3e6) / (w * h)));
  function plant() {
    if (canvas.width < 8 || canvas.height < 8) return;
    layoutAspect = canvas.width / canvas.height;
    layoutWidth = canvas.width;
    const garden = plantGarden(layoutAspect, Math.round(cssH * fullDpr(cssW, cssH)), opts);
    petalCount = garden.petalCount; discCount = garden.discCount;
    gl.bindBuffer(gl.ARRAY_BUFFER, petalInstances); gl.bufferData(gl.ARRAY_BUFFER, garden.petals, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, discInstances); gl.bufferData(gl.ARRAY_BUFFER, garden.discs, gl.STATIC_DRAW);
  }
  function resize() {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(host.clientWidth || r.width));
    const h = Math.max(1, Math.round(host.clientHeight || r.height));
    const d = Math.min(fullDpr(w, h), coarse ? 1.5 : 2) * quality;
    if (w === cssW && h === cssH && d === dpr) return;
    cssW = w; cssH = h; dpr = d;
    canvas.width = Math.max(1, Math.round(w * d));
    canvas.height = Math.max(1, Math.round(h * d));
    sizeGBuffer(canvas.width, canvas.height);
    const asp = canvas.width / canvas.height;
    if (!layoutAspect || Math.abs(asp / layoutAspect - 1) > 0.16 || Math.abs(canvas.width / layoutWidth - 1) > 0.12) plant();
  }

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }
  const wallRGB = hexToRgb(opts.wall);
  const shadowRGB = hexToRgb(opts.shadow);
  const centerRGB = [...hexToRgb(opts.center), 1];
  const iridColors = opts.iridMode === "custom" ? opts.iridColors.slice(0, 4) : [];
  const iridRGB = new Float32Array(12);
  const iridMean = [0, 0, 0];
  iridColors.forEach((c, i) => {
    const rgb = hexToRgb(c);
    for (let k = 0; k < 3; k++) { iridRGB[i * 3 + k] = rgb[k]; iridMean[k] += rgb[k] / iridColors.length; }
  });
  const az = (opts.lightAngle * Math.PI) / 180, el = (opts.lightHeight * Math.PI) / 180;
  const light = [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];

  const target = { x: -1, y: -1 }, mouse = { x: -1, y: -1 }, prev = { x: -1, y: -1 };
  let speed = 0, pointerActive = false, pointerSeen = false, presence = 0;
  function onPointerMove(ev) {
    const r = canvas.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    target.x = (ev.clientX - r.left) / r.width;
    target.y = 1 - (ev.clientY - r.top) / r.height;
    if (!pointerActive) { mouse.x = prev.x = target.x; mouse.y = prev.y = target.y; speed = 0; }
    pointerActive = true; pointerSeen = true;
  }
  const ac = new AbortController();
  const listen = { passive: true, signal: ac.signal };
  window.addEventListener("pointermove", onPointerMove, listen);
  window.addEventListener("pointerdown", onPointerMove, listen);
  window.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") pointerActive = false; }, listen);
  window.addEventListener("blur", () => { pointerActive = false; }, listen);
  window.addEventListener("resize", resize, listen);
  new ResizeObserver(resize).observe(host);

  const ghost = { segs: [], index: 0, t: 0, wait: 0.6, x: -1, y: -1, px: -1, py: -1, on: false };
  function newStroke() {
    const count = 1 + Math.floor(Math.random() * 3);
    ghost.segs = []; let start = null;
    for (let s = 0; s < count; s++) {
      const long = s !== count - 1 && Math.random() < 0.7;
      const dur = long ? 0.8 + Math.random() * 0.2 : 0.7 + Math.random() * 0.1;
      const a = start || [(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2];
      const ang = Math.PI / 2 + (Math.random() - 0.5) * 2 * Math.PI * 0.8;
      const rad = 0.7 + Math.random() * 0.2;
      const b = [Math.cos(ang) * rad, Math.sin(ang) * rad];
      const bump = (long ? 3 : 2) * 0.4;
      const points = Math.max(4, Math.floor(dur * 12));
      const keys = [[0, 0]];
      for (let i = 0; i < points; i++) {
        const x = Math.random(), base = long ? 1 - Math.pow(1 - x, 3) : x;
        keys.push([x, Math.min(1, Math.max(0, base + (Math.random() - 0.5) * bump))]);
      }
      keys.push([1, 1]); keys.sort((p, q) => p[0] - q[0]);
      ghost.segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], dur, keys });
      start = b;
    }
    ghost.index = 0; ghost.t = 0; ghost.on = true;
  }
  function updateGhost(dt) {
    ghost.px = ghost.x; ghost.py = ghost.y;
    if (!opts.idleStrokes || reducedMotion) { ghost.on = false; ghost.x = ghost.y = -1; return; }
    if (!ghost.on) { ghost.wait -= dt; ghost.x = ghost.y = -1; if (ghost.wait <= 0) newStroke(); return; }
    const seg = ghost.segs[ghost.index]; ghost.t += dt;
    const x = Math.min(1, ghost.t / seg.dur); let p = 1;
    for (let i = 1; i < seg.keys.length; i++) {
      const k0 = seg.keys[i - 1], k1 = seg.keys[i];
      if (x <= k1[0]) { p = k1[0] - k0[0] > 1e-6 ? k0[1] + ((k1[1] - k0[1]) * (x - k0[0])) / (k1[0] - k0[0]) : k1[1]; break; }
    }
    ghost.x = (seg.ax + (seg.bx - seg.ax) * p) / 2 + 0.5;
    ghost.y = (seg.ay + (seg.by - seg.ay) * p) / 2 + 0.5;
    if (ghost.t >= seg.dur) { ghost.index++; ghost.t = 0; if (ghost.index >= ghost.segs.length) { ghost.on = false; ghost.wait = 1 + Math.random() * 2; } }
  }

  resize();
  let last = 0, time = 0;
  function drawQuad() { gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  function draw(now, progreso) {
    if (document.hidden || !gFbo || !gTex) { last = 0; return; }
    const dtMs = last ? Math.min(now - last, 50) : 16.7;
    last = now; const dt = dtMs / 1000, deltaMult = Math.min(dtMs, 32) / 16; time += dt;
    const aspect = canvas.width / Math.max(1, canvas.height), unit = layoutUnit(aspect);

    const ease = 1 - Math.pow(1 - 0.4, deltaMult);
    prev.x = mouse.x; prev.y = mouse.y;
    if (pointerSeen) { mouse.x += (target.x - mouse.x) * ease; mouse.y += (target.y - mouse.y) * ease; }
    const vx = ((mouse.x - prev.x) * aspect) / deltaMult, vy = (mouse.y - prev.y) / deltaMult;
    const raw = Math.sqrt(vx * vx + vy * vy);
    speed += (raw - speed) * (raw > 0 ? 0.18 : 0.06);
    const magnitude = 1 - Math.pow(1 - Math.min(1, speed * 50), 2);
    presence += ((pointerActive ? 1 : 0) - presence) * (pointerActive ? 0.35 : 0.12);

    updateGhost(dt);
    const ghostOn = ghost.x > -0.5;
    let gvx = 0, gvy = 0;
    if (ghostOn && ghost.px > -0.5) {
      gvx = ((ghost.x - ghost.px) * aspect) / deltaMult; gvy = (ghost.y - ghost.py) / deltaMult;
      const len = Math.sqrt(gvx * gvx + gvy * gvy);
      if (len > 0.03) { gvx *= 0.03 / len; gvy *= 0.03 / len; }
    }

    const falloff = opts.radius * 0.5 * unit;
    const motion = reducedMotion ? 0 : opts.petalMotion;

    {
      const write = 1 - flowRead;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, flowTex[write], 0);
      gl.viewport(0, 0, FLOW_SIZE, FLOW_SIZE);
      gl.useProgram(progFlow.p);
      bindTex(0, flowTex[flowRead]);
      gl.uniform1i(progFlow.u("tMap"), 0);
      gl.uniform1f(progFlow.u("uFalloff"), falloff);
      gl.uniform1f(progFlow.u("uDissipation"), Math.pow(0.953, 1 / Math.max(0.05, opts.fade)));
      gl.uniform1f(progFlow.u("uDeltaMult"), deltaMult);
      gl.uniform1f(progFlow.u("uOffset"), 0);
      gl.uniform1f(progFlow.u("uAspect"), aspect);
      gl.uniform1f(progFlow.u("uTime"), time);
      gl.uniform1f(progFlow.u("uFloor"), floatTargets ? 0.0004 : 1.2 / 255);
      gl.uniform1f(progFlow.u("uPreset"), 0);
      gl.uniform2f(progFlow.u("uRates"), 0.045, 0.03);
      gl.uniform4f(progFlow.u("uMouse"), mouse.x, mouse.y, prev.x, prev.y);
      gl.uniform2f(progFlow.u("uStamp"), magnitude, presence);
      gl.uniform3f(progFlow.u("uGhost"), ghost.x, ghost.y, ghostOn ? 1 : 0);
      drawQuad(); flowRead = write;
    }

    if (springTex.length) {
      const write = 1 - springRead;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, springTex[write], 0);
      gl.viewport(0, 0, SPRING_SIZE, SPRING_SIZE);
      gl.useProgram(progSpring.p);
      bindTex(0, springTex[springRead]);
      gl.uniform1i(progSpring.u("tPrev"), 0);
      gl.uniform1f(progSpring.u("uFalloff"), falloff * 0.85);
      gl.uniform1f(progSpring.u("uDeltaMult"), deltaMult);
      gl.uniform1f(progSpring.u("uOffset"), 0);
      gl.uniform1f(progSpring.u("uAspect"), aspect);
      gl.uniform4f(progSpring.u("uMouse"), mouse.x, mouse.y, prev.x, prev.y);
      gl.uniform3f(progSpring.u("uVel"), vx, vy, presence);
      gl.uniform3f(progSpring.u("uGhost"), ghost.x, ghost.y, ghostOn ? 1 : 0);
      gl.uniform2f(progSpring.u("uGhostVel"), gvx, gvy);
      drawQuad(); springRead = write;
    }

    const hm = 0.26 * unit * Math.max(0.3, opts.depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gFbo);
    gl.viewport(0, 0, gW, gH);
    gl.clearColor(0.5, 0.5, 0, 0); gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const geom = prog => {
      gl.useProgram(prog.p);
      bindTex(0, flowTex[flowRead]);
      gl.uniform1i(prog.u("tFlow"), 0);
      gl.uniform1f(prog.u("uAspect"), aspect);
      gl.uniform1f(prog.u("uScroll"), 0);
      gl.uniform1f(prog.u("uDepth"), opts.depth);
      gl.uniform1f(prog.u("uHM"), hm);
      gl.uniform2f(prog.u("uScene"), progreso, 0);
      gl.uniform3f(prog.u("uMenu"), 0, 0, 0);
    };
    if (petalCount) {
      geom(progPetal);
      gl.uniform1f(progPetal.u("uVein"), opts.veins);
      gl.uniform1f(progPetal.u("uCrinkle"), opts.crinkle);
      bindTex(1, springTex.length ? springTex[springRead] : zero);
      gl.uniform1i(progPetal.u("tSpring"), 1);
      gl.uniform1f(progPetal.u("uTime"), time);
      gl.uniform1f(progPetal.u("uBloom"), opts.bloom);
      gl.uniform1f(progPetal.u("uBuild"), progreso);
      gl.uniform1f(progPetal.u("uMotion"), motion);
      gl.uniform1f(progPetal.u("uLayer"), 0);
      gl.uniform1f(progPetal.u("uFlutter"), reducedMotion ? 0 : 1);
      gl.bindVertexArray(petalVao);
      gl.drawElementsInstanced(gl.TRIANGLES, pi.length, gl.UNSIGNED_SHORT, 0, petalCount);
    }
    if (discCount) {
      geom(progDisc);
      gl.uniform1f(progDisc.u("uResY"), gH);
      gl.bindVertexArray(discVao);
      gl.drawElementsInstanced(gl.TRIANGLES, di.length, gl.UNSIGNED_SHORT, 0, discCount);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, gResolveFbo);
    gl.blitFramebuffer(0, 0, gW, gH, 0, 0, gW, gH, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progComposite.p);
    bindTex(0, flowTex[flowRead]); bindTex(1, gTex); bindTex(2, zero);
    gl.uniform1i(progComposite.u("tFlow"), 0);
    gl.uniform1i(progComposite.u("tG"), 1);
    gl.uniform1i(progComposite.u("tAir"), 2);
    gl.uniform1f(progComposite.u("uAirOn"), 0);
    gl.uniform2f(progComposite.u("uRes"), canvas.width, canvas.height);
    gl.uniform1f(progComposite.u("uDpr"), dpr);
    gl.uniform1f(progComposite.u("uScroll"), 0);
    gl.uniform1f(progComposite.u("uIrid"), opts.iridescence);
    gl.uniform1f(progComposite.u("uIridCount"), iridColors.length);
    gl.uniform3fv(progComposite.u("uIridColors[0]"), iridRGB);
    gl.uniform3f(progComposite.u("uIridMean"), iridMean[0], iridMean[1], iridMean[2]);
    gl.uniform1f(progComposite.u("uSceneOn"), 1);
    gl.uniform4f(progComposite.u("uCenter"), centerRGB[0], centerRGB[1], centerRGB[2], 1);
    gl.uniform1f(progComposite.u("uGrain"), opts.grain);
    gl.uniform1f(progComposite.u("uHM"), hm);
    gl.uniform1f(progComposite.u("uUnit"), unit);
    gl.uniform3f(progComposite.u("uWall"), wallRGB[0], wallRGB[1], wallRGB[2]);
    gl.uniform3f(progComposite.u("uShadow"), shadowRGB[0], shadowRGB[1], shadowRGB[2]);
    gl.uniform3f(progComposite.u("uLight"), light[0], light[1], light[2]);
    drawQuad();
  }

  return {
    draw,
    destruir() {
      ac.abort();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  };
  }

  let flor = null;
  try { flor = crearFlor(); } catch (e) { console.warn("Preloader sin flor:", e); }

  let paginaLista = document.readyState === "complete";
  if (!paginaLista) window.addEventListener("load", () => { paginaLista = true; }, { once: true });
  const num = pre.querySelector("#bl-num");
  let inicio = null, previo = null, progreso = 0, saliendo = false, terminado = false;

  function cuadro(ahora) {
    if (terminado) return;
    if (inicio === null) inicio = previo = ahora;
    const t = ahora - inicio, dt = Math.min(ahora - previo, 50);
    previo = ahora;

    // Se queda en 90% hasta que la página termine de cargar
    const fondoListo = !document.getElementById("daisy-canvas") || window.bloomelFondoListo;
    const meta = Math.min(t / DURACION_MINIMA, (paginaLista && fondoListo) || t >= DURACION_MAXIMA ? 1 : 0.9);
    progreso = Math.min(meta, progreso + dt / DURACION_MINIMA * 1.5);

    const n = Math.floor(progreso * 100);
    num.textContent = n + "%";
    num.setAttribute("aria-valuenow", n);
    if (flor && !saliendo) flor.draw(ahora, progreso);

    if (progreso >= 1 && !saliendo) {
      saliendo = true;
      setTimeout(salir, 700); // deja ver la flor completa
    }
    requestAnimationFrame(cuadro);
  }

  function salir() {
    pre.classList.add("fuera");
    document.documentElement.style.overflow = overflowPrevio;
    let limpio = false;
    function limpiar() {
      if (limpio) return;
      limpio = true;
      terminado = true;
      window.removeEventListener("resize", medir);
      pre.remove(); style.remove(); fuente.remove(); // primero se quita de la pantalla
      if (flor) flor.destruir();                     // y recién entonces se libera WebGL
    }
    pre.addEventListener("transitionend", e => { if (e.target === pre) limpiar(); });
    setTimeout(limpiar, 2500); // respaldo
  }

  requestAnimationFrame(cuadro);
})();
