/* Vista do para-brisa: rodovia ao entardecer em pseudo-3D.
 *
 * A percepção de velocidade é construída com várias pistas somadas, cada uma
 * escalando com o km/h real: fluxo óptico do asfalto (faixas + juntas de
 * dilatação), objetos altos varrendo a periferia (postes), riscos de
 * velocidade, visão-túnel, tremor de câmera quadrático e mergulho de
 * suspensão na frenagem (o mundo continua fluindo enquanto o capô afunda).
 */
window.MSIM = window.MSIM || {};

MSIM.road = (function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const frac = (v) => v - Math.floor(v);

  const cv = document.getElementById('road');
  const cx = cv.getContext('2d');
  let W = 0, H = 0, horizon = 0;
  let horY = 0;              // horizonte efetivo do frame (com pitch)
  let pitch = 0;             // mergulho de frenagem / agachada de aceleração

  function resize() {
    W = cv.width = window.innerWidth;
    H = cv.height = window.innerHeight;
    horizon = H * 0.34;
  }
  window.addEventListener('resize', resize);
  resize();

  // faixas de montanha (geradas uma vez)
  function ridge(seed, n) {
    const pts = [];
    let y = 0;
    for (let i = 0; i <= n; i++) {
      y += Math.sin(i * seed * 1.7 + seed * 13) * 0.5 + (Math.sin(i * 0.7 + seed * 5) * 0.4);
      pts.push(y);
    }
    return pts;
  }
  const R1 = ridge(1.3, 40), R2 = ridge(2.1, 60);

  function project(z, xw) {
    // z em metros à frente, xw deslocamento lateral em metros
    const s = 1 / (z * 0.05 + 0.33);
    return {
      x: W / 2 + xw * s * W * 0.062,
      y: horY + (H - horY) * s * 0.60,
      s,
    };
  }

  function curveAt(dist, z) {
    // curvas suaves ao longo do percurso (deslocamento lateral em metros)
    const k = Math.sin(dist * 0.004) * 0.6 + Math.sin(dist * 0.0013 + 2) * 0.9;
    return k * z * z * 0.0005;
  }

  const ROAD_W = 4.6;        // meia-largura da pista em "metros"

  function draw(st, shake, kmh) {
    const dist = st.distance;

    // céu — entardecer
    const sky = cx.createLinearGradient(0, 0, 0, horY);
    sky.addColorStop(0, '#141c33');
    sky.addColorStop(0.55, '#33395e');
    sky.addColorStop(0.82, '#8a5a52');
    sky.addColorStop(1, '#d98a56');
    cx.fillStyle = sky;
    cx.fillRect(0, 0, W, horY + 2);

    // sol baixo
    const sunX = W * 0.68, sunY = horY - H * 0.035;
    const sg = cx.createRadialGradient(sunX, sunY, 2, sunX, sunY, H * 0.13);
    sg.addColorStop(0, 'rgba(255,214,150,.95)');
    sg.addColorStop(0.25, 'rgba(255,170,100,.45)');
    sg.addColorStop(1, 'rgba(255,150,80,0)');
    cx.fillStyle = sg;
    cx.fillRect(sunX - H * 0.14, sunY - H * 0.14, H * 0.28, H * 0.28);

    // montanhas
    drawRidge(R1, horY, H * 0.055, '#232a44', 0.9);
    drawRidge(R2, horY, H * 0.028, '#1a2036', 1.6);

    // solo
    const gnd = cx.createLinearGradient(0, horY, 0, H);
    gnd.addColorStop(0, '#2c2630');
    gnd.addColorStop(0.2, '#211d26');
    gnd.addColorStop(1, '#100e13');
    cx.fillStyle = gnd;
    cx.fillRect(0, horY, W, H - horY);

    cx.save();
    cx.translate(shake.x, shake.y);

    // pista — desenhada em fatias do fundo para frente
    const STEPS = 90, ZMAX = 120;
    let prev = null;
    for (let i = STEPS; i >= 0; i--) {
      const z = 0.5 + (i / STEPS) * (i / STEPS) * ZMAX;
      const c = curveAt(dist, z);
      const pl = project(z, -ROAD_W + c);
      const pr = project(z, ROAD_W + c);
      if (prev) {
        const worldZ = dist + z;
        // asfalto
        cx.fillStyle = (Math.floor(worldZ / 4) % 2) ? '#4a4650' : '#46424c';
        quad(pl, pr, prev.pl, prev.pr);
        // juntas de dilatação: linhas transversais que varrem rápido no near-field
        if (Math.floor(worldZ / 17) !== Math.floor((dist + prev.z) / 17)) {
          cx.strokeStyle = 'rgba(12,10,16,.5)';
          cx.lineWidth = Math.max(1, pl.s * 5);
          cx.beginPath();
          cx.moveTo(pl.x, pl.y);
          cx.lineTo(pr.x, pr.y);
          cx.stroke();
        }
        // bordas brancas
        edge(pl, prev.pl, '#efe9e0');
        edge(pr, prev.pr, '#efe9e0');
        // faixa central tracejada
        if (Math.floor(worldZ / 6) % 2 === 0) {
          const ml = project(z, -0.20 + c), mr = project(z, 0.20 + c);
          const pml = project(prev.z, -0.20 + prev.c), pmr = project(prev.z, 0.20 + prev.c);
          cx.fillStyle = '#f0d878';
          quad(ml, mr, pml, pmr);
        }
      }
      prev = { pl, pr, z, c };
    }

    // objetos de beira de estrada (ordenados do fundo para a frente)
    const items = [];
    for (let m = 0; m < 10; m++) {
      const wz = (Math.floor((dist + 6) / 13) + m) * 13;   // balizadores refletivos
      const z = wz - dist;
      if (z >= 2 && z <= 115) items.push({ type: 'post', z });
    }
    for (let m = 0; m < 6; m++) {
      const wz = (Math.floor((dist + 10) / 42) + m) * 42;  // postes de energia
      const z = wz - dist;
      if (z >= 2.5 && z <= 190) items.push({ type: 'pole', z });
    }
    items.sort((a, b) => b.z - a.z);
    for (const it of items) {
      const c = curveAt(dist, it.z);
      if (it.type === 'post') {
        for (const side of [-1, 1]) {
          const p = project(it.z, side * (ROAD_W + 1.6) + c);
          const h = p.s * H * 0.09;
          cx.fillStyle = '#141218';
          cx.fillRect(p.x - p.s * 3, p.y - h, p.s * 6, h);
          cx.fillStyle = side < 0 ? '#ffd48a' : '#ff7b6b';
          cx.fillRect(p.x - p.s * 3, p.y - h, p.s * 6, p.s * 8);
        }
      } else {
        // poste de energia alto no lado esquerdo: referência que "chicoteia"
        const p = project(it.z, -(ROAD_W + 3.6) + c);
        const h = p.s * H * 0.52;
        cx.fillStyle = '#0d0c11';
        cx.fillRect(p.x - p.s * 3.5, p.y - h, p.s * 7, h);
        cx.fillRect(p.x - p.s * 26, p.y - h, p.s * 52, p.s * 5);   // travessa
        cx.fillRect(p.x - p.s * 18, p.y - h + p.s * 12, p.s * 36, p.s * 4);
      }
    }

    // capô do Mustang
    drawHood();
    cx.restore();

    // pistas de alta velocidade (fora do shake, coladas na "câmera")
    drawStreaks(kmh, dist);
    drawTunnel(kmh);
  }

  function quad(a, b, pa, pb) {
    cx.beginPath();
    cx.moveTo(a.x, a.y);
    cx.lineTo(b.x, b.y);
    cx.lineTo(pb.x, pb.y);
    cx.lineTo(pa.x, pa.y);
    cx.closePath();
    cx.fill();
  }

  function edge(p, pp, color) {
    cx.strokeStyle = color;
    cx.lineWidth = Math.max(1.2, p.s * 6);
    cx.beginPath();
    cx.moveTo(p.x, p.y);
    cx.lineTo(pp.x, pp.y);
    cx.stroke();
  }

  function drawRidge(R, hy, amp, color, sx) {
    cx.fillStyle = color;
    cx.beginPath();
    cx.moveTo(0, hy);
    for (let i = 0; i < R.length; i++) {
      cx.lineTo((i / (R.length - 1)) * W, hy - Math.abs(R[i] * sx) * amp - 2);
    }
    cx.lineTo(W, hy);
    cx.closePath();
    cx.fill();
  }

  function drawHood() {
    const hy = H * 0.60;
    const g = cx.createLinearGradient(0, hy, 0, H * 0.78);
    g.addColorStop(0, '#0b1220');
    g.addColorStop(0.5, '#111a30');
    g.addColorStop(1, '#070b14');
    cx.fillStyle = g;
    cx.beginPath();
    cx.moveTo(-20, H * 0.80);
    cx.quadraticCurveTo(W * 0.18, hy + H * 0.04, W * 0.5, hy + H * 0.028);
    cx.quadraticCurveTo(W * 0.82, hy + H * 0.04, W + 20, H * 0.80);
    cx.lineTo(W + 20, H);
    cx.lineTo(-20, H);
    cx.closePath();
    cx.fill();

    // reflexo na borda do capô
    cx.strokeStyle = 'rgba(150,180,240,.22)';
    cx.lineWidth = 2.5;
    cx.beginPath();
    cx.moveTo(-20, H * 0.80);
    cx.quadraticCurveTo(W * 0.18, hy + H * 0.04, W * 0.5, hy + H * 0.028);
    cx.quadraticCurveTo(W * 0.82, hy + H * 0.04, W + 20, H * 0.80);
    cx.stroke();

    // vincos/entradas de ar do capô
    cx.strokeStyle = 'rgba(120,150,210,.14)';
    cx.lineWidth = 3;
    for (const s of [-1, 1]) {
      cx.beginPath();
      cx.moveTo(W * 0.5 + s * W * 0.075, hy + H * 0.035);
      cx.quadraticCurveTo(W * 0.5 + s * W * 0.115, hy + H * 0.09, W * 0.5 + s * W * 0.17, H * 0.82);
      cx.stroke();
    }
    // brilho do pôr do sol no capô
    const shine = cx.createRadialGradient(W * 0.66, hy + H * 0.03, 4, W * 0.66, hy + H * 0.03, W * 0.22);
    shine.addColorStop(0, 'rgba(255,160,90,.10)');
    shine.addColorStop(1, 'rgba(255,160,90,0)');
    cx.fillStyle = shine;
    cx.fillRect(0, hy, W, H * 0.25);
  }

  // riscos de velocidade: começam sutis acima de ~110 km/h e ficam
  // agressivos perto do fim do velocímetro
  function drawStreaks(kmh, dist) {
    const it = clamp((kmh - 110) / 150, 0, 1);
    if (it <= 0) return;
    const n = Math.round(6 + it * 18);
    const cxp = W / 2, cyp = horY + H * 0.06;
    cx.save();
    cx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const h1 = frac(Math.sin(i * 127.13) * 43758.55);
      const ang = h1 * Math.PI * 2;
      const phase = frac(dist * (0.015 + 0.045 * frac(h1 * 7.3)) + h1);
      const r0 = (0.32 + 0.7 * phase) * Math.hypot(W, H) * 0.5;
      const xd = Math.cos(ang), yd = Math.sin(ang) * 0.72;
      const x1 = cxp + xd * r0, y1 = cyp + yd * r0;
      // só na periferia — o centro da visão fica limpo
      if (x1 > W * 0.22 && x1 < W * 0.78 && y1 > H * 0.12 && y1 < H * 0.75) continue;
      const len = (26 + 230 * it) * (0.35 + phase);
      cx.strokeStyle = `rgba(215,224,242,${((0.05 + 0.20 * it) * (0.35 + 0.65 * phase)).toFixed(3)})`;
      cx.lineWidth = 1 + 1.6 * it;
      cx.beginPath();
      cx.moveTo(x1, y1);
      cx.lineTo(x1 + xd * len, y1 + yd * len);
      cx.stroke();
    }
    cx.restore();
  }

  // visão-túnel progressiva
  function drawTunnel(kmh) {
    const it = clamp((kmh - 90) / 180, 0, 1);
    if (it <= 0) return;
    const r = Math.hypot(W, H) * 0.62;
    const g = cx.createRadialGradient(W / 2, horY + H * 0.12, r * (0.62 - 0.20 * it), W / 2, horY + H * 0.12, r);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${(0.40 * it).toFixed(3)})`);
    cx.fillStyle = g;
    cx.fillRect(0, 0, W, H);
  }

  let shakePhase = 0;
  function update(st, dt) {
    const kmh = Math.abs(st.speed) * 3.6;

    // mergulho de frenagem / agachada de aceleração (suspensão):
    // nariz afunda ao frear -> a visão gira para baixo -> horizonte SOBE
    const dive = (st.brake * 16 - st.throttle * 5) * clamp(kmh / 60, 0, 1);
    pitch += (dive - pitch) * Math.min(1, dt * 5);
    horY = horizon - pitch;

    shakePhase += dt * (6 + st.rpm / 300);
    let amp = (st.running ? 0.4 + st.rpm / 6500 : 0)
      + Math.pow(kmh / 120, 2) * 2.6
      + (st.wheelspin ? 2.2 : 0) + (st.skidding ? 1.8 : 0);
    amp = Math.min(amp, 12);
    const shake = {
      x: Math.sin(shakePhase * 1.7) * amp,
      y: Math.cos(shakePhase * 2.3) * amp * 0.8,
    };
    draw(st, shake, kmh);
  }

  return { update };
})();
