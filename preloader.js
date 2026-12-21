(() => {
  // true = sale una sola vez por sesión. Ponlo en false mientras haces pruebas.
  const SOLO_UNA_VEZ = true;

  const CONFIG = {
    logo: "https://static.wixstatic.com/shapes/f0324d_369ffaeae35d47cb8a0765d7aa01edd2.svg",
    fondo: "#E4E3E0",
    texto: "#2B2A29",
    contorno: "#8B8A90",
    petalos: ["#FFFFFF", "#F6F5F2", "#ECEAE6"], // de afuera hacia adentro
    polen: ["#F6C12C", "#D99A0B"],
    duracionMinima: 2200, // ms
    duracionMaxima: 7000  // ms: nunca bloquea más que esto
  };

  const reducir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducir) return;
  if (SOLO_UNA_VEZ) {
    try {
      if (sessionStorage.getItem("bloomelIntroShown")) return;
      sessionStorage.setItem("bloomelIntroShown", "true");
    } catch {}
  }

  const style = document.createElement("style");
  style.textContent = `
    #bl-pre {
      position: fixed; inset: 0; z-index: 999999;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 28px; background: ${CONFIG.fondo}; color: ${CONFIG.texto};
      transition: opacity .8s ease, visibility .8s;
    }
    #bl-pre.fuera { opacity: 0; visibility: hidden; pointer-events: none; }
    #bl-logo { width: clamp(150px, 24vw, 250px); height: auto; }
    #bl-flor { width: min(58vw, 36vh, 260px); aspect-ratio: 1; image-rendering: pixelated; }
    #bl-num { font: 600 15px/1 ui-monospace, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
  `;
  document.head.appendChild(style);

  const N = 33; // píxeles por lado de la camelia
  const pre = document.createElement("div");
  pre.id = "bl-pre";
  pre.innerHTML = `
    <img id="bl-logo" src="${CONFIG.logo}" alt="Bloomel">
    <canvas id="bl-flor" width="${N}" height="${N}" aria-hidden="true"></canvas>
    <div id="bl-num" role="progressbar" aria-label="Cargando" aria-valuemin="0" aria-valuemax="100">0%</div>
  `;
  document.body.appendChild(pre);
  const overflowPrevio = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";

  // --- Camelia en píxeles: anillos de pétalos redondeados ---
  // [radio, cantidad de pétalos, giro, color]
  const ANILLOS = [
    [16.0, 6, 0.00, 0],
    [12.2, 5, 0.55, 1],
    [ 8.8, 5, 0.00, 2],
    [ 5.6, 4, 0.60, 0]
  ];
  const borde = (dx, dy, [r, n, giro]) =>
    r * (0.84 + 0.16 * Math.pow(Math.abs(Math.sin((Math.atan2(dy, dx) + giro) * n / 2)), 0.45));

  // Índice del anillo superior que cubre el punto (-1 = fuera de la flor)
  function capa(x, y) {
    const dx = x - (N - 1) / 2, dy = y - (N - 1) / 2, d = Math.hypot(dx, dy);
    for (let i = ANILLOS.length - 1; i >= 0; i--) if (d <= borde(dx, dy, ANILLOS[i])) return i;
    return -1;
  }

  const pixeles = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = capa(x, y);
    const d = Math.hypot(x - (N - 1) / 2, y - (N - 1) / 2);
    let color;
    if (d <= 3.3) color = CONFIG.polen[(x + y) % 2];
    else if (c < 0) continue;
    else {
      const esBorde = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => capa(x + a, y + b) < c);
      color = esBorde ? CONFIG.contorno : CONFIG.petalos[ANILLOS[c][3]];
    }
    // Orden de aparición: del centro hacia afuera, con algo de azar
    pixeles.push({ x, y, color, orden: d + Math.random() * 3 });
  }
  pixeles.sort((a, b) => a.orden - b.orden);

  // --- Progreso y salida ---
  const ctx = pre.querySelector("#bl-flor").getContext("2d");
  const num = pre.querySelector("#bl-num");
  let paginaLista = document.readyState === "complete";
  if (!paginaLista) window.addEventListener("load", () => { paginaLista = true; }, { once: true });

  let inicio = null, previo = null, progreso = 0, dibujados = 0;

  function cuadro(ahora) {
    if (inicio === null) inicio = previo = ahora;
    const t = ahora - inicio, dt = Math.min(ahora - previo, 50);
    previo = ahora;

    // Se queda en 90% hasta que la página termine de cargar
    const listo = paginaLista || t >= CONFIG.duracionMaxima;
    const meta = Math.min(t / CONFIG.duracionMinima, listo ? 1 : 0.9) * 100;
    progreso = Math.min(meta, progreso + dt * 100 / CONFIG.duracionMinima * 1.5);

    const hasta = Math.floor(pixeles.length * progreso / 100);
    for (; dibujados < hasta; dibujados++) {
      const p = pixeles[dibujados];
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 1, 1);
    }
    const entero = Math.floor(progreso);
    num.textContent = entero + "%";
    num.setAttribute("aria-valuenow", entero);

    if (entero < 100) requestAnimationFrame(cuadro);
    else setTimeout(salir, 350); // deja ver la flor completa
  }

  function salir() {
    pre.classList.add("fuera");
    document.documentElement.style.overflow = overflowPrevio;
    setTimeout(() => { pre.remove(); style.remove(); }, 850);
  }

  requestAnimationFrame(cuadro);
})();
