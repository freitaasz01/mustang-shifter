/* Vista do para-brisa: rodovia ao entardecer em pseudo-3D.
 * A estrada responde à distância percorrida pela física; a câmera treme
 * levemente com o giro do motor e a velocidade.
 */
window.MSIM = window.MSIM || {};

MSIM.road = (function () {
  const cv = document.getElementById('road');
  const cx = cv.getContext('2d');
  let W = 0, H = 0, horizon = 0;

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
    const s = 1 / (z * 0.055 + 0.35);
    return {
      x: W / 2 + xw * s * W * 0.055,
      y: horizon + (H - horizon) * s * 0.60,
      s,
    };
  }

  function curveAt(dist, z) {
    // curvas suaves ao longo do percurso (deslocamento lateral em metros)
    const k = Math.sin(dist * 0.004) * 0.6 + Math.sin(dist * 0.0013 + 2) * 0.9;
    return k * z * z * 0.0005;
  }

  function draw(st, shake) {
    const dist = st.distance;

    // céu — entardecer
    const sky = cx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#141c33');
    sky.addColorStop(0.55, '#33395e');
    sky.addColorStop(0.82, '#8a5a52');
    sky.addColorStop(1, '#d98a56');
    cx.fillStyle = sky;
    cx.fillRect(0, 0, W, horizon + 2);

    // sol baixo
    const sunX = W * 0.68, sunY = horizon - H * 0.035;
    const sg = cx.createRadialGradient(sunX, sunY, 2, sunX, sunY, H * 0.13);
    sg.addColorStop(0, 'rgba(255,214,150,.95)');
    sg.addColorStop(0.25, 'rgba(255,170,100,.45)');
    sg.addColorStop(1, 'rgba(255,150,80,0)');
    cx.fillStyle = sg;
    cx.fillRect(sunX - H * 0.14, sunY - H * 0.14, H * 0.28, H * 0.28);

    // montanhas
    drawRidge(R1, horizon, H * 0.055, '#232a44', 0.9);
    drawRidge(R2, horizon, H * 0.028, '#1a2036', 1.6);

    // solo
    const gnd = cx.createLinearGradient(0, horizon, 0, H);
    gnd.addColorStop(0, '#2c2630');
    gnd.addColorStop(0.2, '#211d26');
    gnd.addColorStop(1, '#100e13');
    cx.fillStyle = gnd;
    cx.fillRect(0, horizon, W, H - horizon);

    cx.save();
    cx.translate(shake.x, shake.y);

    // pista — desenhada em fatias do fundo para frente
    const ROAD_W = 4.6;          // meia-largura em "metros"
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
        // bordas brancas
        edge(pl, prev.pl, 0.14, '#efe9e0');
        edge(pr, prev.pr, -0.14, '#efe9e0');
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

    // postes refletores
    cx.fillStyle = '#0e0d11';
    for (let m = 0; m < 6; m++) {
      const worldZ = (Math.floor((dist + 8) / 26) + m) * 26;
      const z = worldZ - dist;
      if (z < 2 || z > 110) continue;
      const c = curveAt(dist, z);
      for (const side of [-1, 1]) {
        const p = project(z, side * (ROAD_W + 1.6) + c);
        const h = p.s * H * 0.09;
        cx.fillStyle = '#141218';
        cx.fillRect(p.x - p.s * 3, p.y - h, p.s * 6, h);
        cx.fillStyle = side < 0 ? '#ffd48a' : '#ff7b6b';
        cx.fillRect(p.x - p.s * 3, p.y - h, p.s * 6, p.s * 8);
      }
    }

    // capô do Mustang
    drawHood();
    cx.restore();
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

  function edge(p, pp, off, color) {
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

  let shakePhase = 0;
  function update(st, dt) {
    shakePhase += dt * (6 + st.rpm / 300);
    const amp = (st.running ? 0.4 + st.rpm / 6500 : 0) + Math.abs(st.speed) * 0.02
      + (st.wheelspin ? 2.2 : 0) + (st.skidding ? 1.6 : 0);
    const shake = {
      x: Math.sin(shakePhase * 1.7) * amp,
      y: Math.cos(shakePhase * 2.3) * amp * 0.8,
    };
    draw(st, shake);
  }

  return { update };
})();
