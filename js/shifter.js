/* Câmbio manual em H de 6 marchas (padrão igual ao gravado na manopla):
 *
 *      1   3   5
 *      |   |   |
 *      +---+---+---+   <- corredor do neutro (mola centra entre 3ª e 4ª)
 *      |   |   |   |
 *      2   4   6   R   <- ré: empurre firme à direita (trava) e para baixo
 *
 * A alavanca é agarrada com o mouse (clique e segure na manopla) e arrastada
 * pelas gates com paredes, funil de entrada, mola de retorno ao neutro,
 * resistência extra para a ré e bloqueio com ranger de engrenagem quando a
 * troca é feita errado (sem embreagem / ré em movimento).
 */
window.MSIM = window.MSIM || {};

MSIM.shifter = (function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const svg = document.getElementById('shifter-svg');

  // geometria da gate (unidades) -> tela (px do viewBox 260x320)
  const REST = { x: 1, y: 0 };          // mola centra na coluna 3/4
  const BX = 130, BY = 236;             // base da alavanca (pivô, sob a coifa)
  const KH = 92;                        // altura da manopla acima da base
  const SX = 37;                        // px por coluna
  const SY = 50;                        // px por unidade de y
  const GX0 = 1.5;                      // centro visual do padrão (cols 0..3)

  const pos = { x: REST.x, y: 0 };      // posição atual (contínua)
  const vel = { x: 0, y: 0 };           // para a mola com peso
  let grabbing = false;
  let grabOff = { x: 0, y: 0 };
  let engaged = 0;                      // marcha atualmente engatada
  let grinding = false;

  function gearAt(col, dir) {
    if (col === 3) return dir > 0 ? -1 : 0;   // ré: coluna extra à direita, para baixo
    const table = { 0: [1, 2], 1: [3, 4], 2: [5, 6] };
    return dir < 0 ? table[col][0] : table[col][1];
  }

  function knobScreen() {
    // posição da manopla no viewBox, com leve perspectiva
    const gx = (pos.x - GX0) * SX;
    const gy = pos.y * SY * (pos.y < 0 ? 0.88 : 1);
    return {
      x: BX + gx,
      y: BY - KH + gy,
      s: 1 + pos.y * 0.05,
    };
  }

  /* ---------- construção do SVG ---------- */

  svg.innerHTML = `
  <defs>
    <radialGradient id="g-knob" cx="38%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#6a6f78"/>
      <stop offset="35%" stop-color="#3a3e46"/>
      <stop offset="70%" stop-color="#17191e"/>
      <stop offset="100%" stop-color="#08090b"/>
    </radialGradient>
    <radialGradient id="g-knobtop" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#2b2e35"/>
      <stop offset="80%" stop-color="#101216"/>
      <stop offset="100%" stop-color="#07080a"/>
    </radialGradient>
    <linearGradient id="g-rod" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#4c515c"/>
      <stop offset="30%" stop-color="#c9d2de"/>
      <stop offset="50%" stop-color="#f2f6fb"/>
      <stop offset="70%" stop-color="#9aa3b0"/>
      <stop offset="100%" stop-color="#3c414b"/>
    </linearGradient>
    <radialGradient id="g-boot" cx="50%" cy="40%" r="70%">
      <stop offset="0%" stop-color="#1c1e24"/>
      <stop offset="70%" stop-color="#0d0e12"/>
      <stop offset="100%" stop-color="#060709"/>
    </radialGradient>
    <linearGradient id="g-plate" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#191c24"/>
      <stop offset="55%" stop-color="#101319"/>
      <stop offset="100%" stop-color="#0a0c10"/>
    </linearGradient>
    <linearGradient id="g-ring" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8b93a1"/>
      <stop offset="45%" stop-color="#3f444e"/>
      <stop offset="60%" stop-color="#6d7480"/>
      <stop offset="100%" stop-color="#23262d"/>
    </linearGradient>
    <filter id="f-soft" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4"/>
    </filter>
  </defs>

  <!-- placa do console -->
  <rect x="8" y="96" width="244" height="216" rx="26" fill="url(#g-plate)"
        stroke="#232836" stroke-width="1.5"/>
  <rect x="16" y="104" width="228" height="200" rx="20" fill="none"
        stroke="rgba(150,110,70,.28)" stroke-width="1.6" stroke-dasharray="4 5"/>

  <!-- anel cromado da coifa (octógono estilo S550) -->
  <polygon points="66,158 100,138 160,138 194,158 194,262 160,288 100,288 66,262"
           fill="url(#g-ring)" opacity="0.95"/>
  <polygon points="72,161 103,143 157,143 188,161 188,259 157,282 103,282 72,259"
           fill="#0a0b0e"/>

  <!-- sombra da manopla -->
  <ellipse id="sh-shadow" cx="130" cy="232" rx="34" ry="13" fill="#000" opacity="0.55" filter="url(#f-soft)"/>

  <!-- coifa de couro (cone que segue a alavanca) -->
  <path id="sh-boot" d="" fill="url(#g-boot)" stroke="#000" stroke-width="0.6"/>
  <path id="sh-fold1" d="" fill="none" stroke="rgba(70,74,86,.5)" stroke-width="1.4"/>
  <path id="sh-fold2" d="" fill="none" stroke="rgba(70,74,86,.4)" stroke-width="1.2"/>
  <path id="sh-fold3" d="" fill="none" stroke="rgba(70,74,86,.3)" stroke-width="1"/>

  <!-- haste cromada -->
  <path id="sh-rod" d="" fill="url(#g-rod)"/>

  <!-- manopla -->
  <g id="sh-knob" class="knob-grab">
    <ellipse cx="0" cy="7" rx="32" ry="36" fill="url(#g-knob)"/>
    <ellipse cx="0" cy="-15" rx="25" ry="14" fill="url(#g-knobtop)" stroke="#3a3f49" stroke-width="1"/>
    <!-- gravação do padrão de marchas (idêntico à gate real do simulador) -->
    <g stroke="#c8cdd8" stroke-width="1.1" fill="#c8cdd8" font-family="Arial" font-size="6.4" text-anchor="middle" opacity="0.9" transform="translate(0,-2) scale(1.18)">
      <line x1="-13" y1="-13" x2="13" y2="-13"/>
      <line x1="-13" y1="-18" x2="-13" y2="-8"/>
      <line x1="-4.4" y1="-18" x2="-4.4" y2="-8"/>
      <line x1="4.4"  y1="-18" x2="4.4"  y2="-8"/>
      <line x1="13"   y1="-13" x2="13"   y2="-8"/>
      <text x="-13"  y="-19.5" stroke="none">1</text>
      <text x="-4.4" y="-19.5" stroke="none">3</text>
      <text x="4.4"  y="-19.5" stroke="none">5</text>
      <text x="-13"  y="-3.5"  stroke="none">2</text>
      <text x="-4.4" y="-3.5"  stroke="none">4</text>
      <text x="4.4"  y="-3.5"  stroke="none">6</text>
      <text x="13"   y="-3.5"  stroke="none">R</text>
    </g>
    <ellipse cx="-11" cy="-4" rx="9" ry="15" fill="rgba(255,255,255,.10)"/>
  </g>`;

  const elShadow = svg.querySelector('#sh-shadow');
  const elBoot = svg.querySelector('#sh-boot');
  const elFolds = [1, 2, 3].map((i) => svg.querySelector('#sh-fold' + i));
  const elRod = svg.querySelector('#sh-rod');
  const elKnob = svg.querySelector('#sh-knob');

  /* ---------- restrições da gate ---------- */

  // Gate rígida em H: ou você está numa PERNA (movimento só vertical, coluna
  // travada) ou está no CORREDOR do neutro (movimento só lateral, com folga
  // mínima). A perna só abre quando a alavanca está alinhada com a coluna.
  // Diagonais são fisicamente impossíveis, como num câmbio de verdade.
  const RAIL = 0.13;       // folga vertical dentro do corredor
  const CAPTURE = 0.16;    // alinhamento necessário para entrar na perna

  function constrain(dx, dy) {
    // dentro de uma perna? (decidido pela posição ATUAL da alavanca)
    if (Math.abs(pos.y) > RAIL + 0.02) {
      const col = Math.round(clamp(pos.x, 0, 3));
      const yMin = col === 3 ? -RAIL : -1;     // ré só tem perna para baixo
      return { x: col, y: clamp(dy, yMin, 1), col };
    }

    // no corredor do neutro (batente esquerdo = coluna da 1ª/2ª)
    let x = clamp(dx, -0.1, 3.6);
    if (x > 2.35) x = 2.35 + (x - 2.35) * 0.55; // trava da ré: mola resiste à direita
    const col = Math.round(clamp(x, 0, 3));
    const dxc = Math.abs(x - col);

    let y;
    if (dxc < CAPTURE) {
      const yMin = col === 3 ? -0.04 : -1;
      y = clamp(dy, yMin, 1);
      if (Math.abs(y) > RAIL) x = col;         // entrou na perna: alinha exato
    } else {
      y = clamp(dy, -RAIL, RAIL);              // desalinhado: só desliza no corredor
    }
    return { x, y, col };
  }

  function attemptEngage(col, dir) {
    const g = gearAt(col, dir);
    if (g === 0) return 'ok';
    const r = MSIM.physics.requestEngage(g);
    if (r === 'ok') {
      engaged = g;
      MSIM.audio.clunk();
    }
    return r;
  }

  function disengage() {
    if (engaged !== 0) {
      engaged = 0;
      MSIM.physics.requestEngage(0);
    }
  }

  function forceNeutral() {
    disengage();
    pos.x = REST.x; pos.y = 0;
    vel.x = vel.y = 0;
  }

  /* ---------- ponteiro ---------- */

  function svgPoint(ev) {
    // usa a matriz real do SVG: imune a letterbox/aspecto da janela
    const m = svg.getScreenCTM();
    if (!m) return { x: BX, y: BY };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  svg.addEventListener('pointerdown', (ev) => {
    const p = svgPoint(ev);
    const k = knobScreen();
    const dx = p.x - k.x, dy = p.y - k.y;
    if (dx * dx + dy * dy > 46 * 46) return;        // só agarra na manopla
    grabbing = true;
    elKnob.classList.add('grabbing');
    grabOff = {
      x: pos.x - ((p.x - BX) / SX + GX0),
      y: pos.y - (p.y - (BY - KH)) / SY,
    };
    svg.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });

  svg.addEventListener('pointermove', (ev) => {
    if (!grabbing) return;
    const p = svgPoint(ev);
    const want = {
      x: (p.x - BX) / SX + GX0 + grabOff.x,
      y: (p.y - (BY - KH)) / SY + grabOff.y,
    };
    moveTo(want.x, want.y);
  });

  function release() {
    if (!grabbing) return;
    grabbing = false;
    elKnob.classList.remove('grabbing');
    setGrind(false);
  }
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);

  function setGrind(on) {
    if (on !== grinding) {
      grinding = on;
      MSIM.audio.setGrind(on);
    }
  }

  function moveTo(wx, wy) {
    const c = constrain(wx, wy);
    let { x, y, col } = c;

    if (engaged !== 0) {
      // já em marcha: sair do slot desengata (passa pelo neutro)
      pos.x = x; pos.y = y;
      if (Math.abs(y) < 0.45) disengage();
      setGrind(false);
      return;
    }

    // tentando entrar num slot
    if (Math.abs(y) > 0.5) {
      const dir = Math.sign(y);
      const res = attemptEngage(col, dir);
      if (res === 'ok') {
        pos.x = col;
        pos.y = dir;                                 // encaixa no fundo do slot
        setGrind(false);
        return;
      }
      // bloqueado: para no colar do sincronizador e range enquanto força
      pos.x = x;
      pos.y = dir * 0.5;
      setGrind(Math.abs(wy) > 0.6);
      return;
    }

    setGrind(false);
    pos.x = x; pos.y = y;
  }

  /* ---------- mola / animação ---------- */

  function tick(dt) {
    if (!grabbing) {
      const target = engaged !== 0
        ? { x: colOf(engaged), y: engaged === -1 ? 1 : (engaged % 2 === 1 ? -1 : 1) }
        : REST;
      // mola amortecida (peso da alavanca)
      const K = 190, D = 16;
      vel.x += ((target.x - pos.x) * K - vel.x * D) * dt;
      vel.y += ((target.y - pos.y) * K - vel.y * D) * dt;
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
      setGrind(false);
    } else {
      vel.x = vel.y = 0;
    }
    draw();
  }

  function colOf(g) {
    if (g === -1) return 3;
    return Math.floor((g - 1) / 2);
  }

  function draw() {
    const st = MSIM.physics.state;
    let k = knobScreen();

    // vibração: motor em marcha + ranger de engrenagem
    let jx = 0, jy = 0;
    if (grinding) { jx = (Math.random() - 0.5) * 3.4; jy = (Math.random() - 0.5) * 3.4; }
    else if (st.running) {
      const a = 0.35 + st.rpm / 7000;
      jx = (Math.random() - 0.5) * 0.55 * a;
      jy = (Math.random() - 0.5) * 0.55 * a;
    }
    const kx = k.x + jx, ky = k.y + jy;

    // manopla
    elKnob.setAttribute('transform', `translate(${kx},${ky}) scale(${k.s})`);

    // sombra acompanha no plano do console
    elShadow.setAttribute('cx', BX + (pos.x - GX0) * SX * 0.9);
    elShadow.setAttribute('cy', BY + pos.y * 7);
    elShadow.setAttribute('rx', 34 - Math.abs(pos.y) * 4);

    // haste: da coifa até a manopla
    const topX = kx, topY = ky + 24;
    const baseX = BX + (pos.x - GX0) * SX * 0.28;
    const baseY = BY - 26;
    const dx = topX - baseX, dy = topY - baseY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;             // normal
    const w1 = 7, w2 = 5;                            // largura base/topo
    elRod.setAttribute('d',
      `M ${baseX + nx * w1} ${baseY + ny * w1}
       L ${topX + nx * w2} ${topY + ny * w2}
       L ${topX - nx * w2} ${topY - ny * w2}
       L ${baseX - nx * w1} ${baseY - ny * w1} Z`);

    // coifa: cone de couro da base até um colar abaixo da manopla
    const cx = BX, cy = BY;
    const tipX = baseX + dx * 0.42, tipY = baseY + dy * 0.42;
    elBoot.setAttribute('d',
      `M ${cx - 52} ${cy + 8}
       C ${cx - 50} ${cy - 18}, ${tipX - 16} ${tipY + 10}, ${tipX - 8} ${tipY}
       L ${tipX + 8} ${tipY}
       C ${tipX + 16} ${tipY + 10}, ${cx + 50} ${cy - 18}, ${cx + 52} ${cy + 8}
       C ${cx + 30} ${cy + 22}, ${cx - 30} ${cy + 22}, ${cx - 52} ${cy + 8} Z`);
    elFolds.forEach((f, i) => {
      const t = 0.3 + i * 0.24;
      const fx = cx + (tipX - cx) * t, fy = cy + (tipY - cy - 6) * t;
      const rw = 46 * (1 - t * 0.72);
      f.setAttribute('d', `M ${fx - rw} ${fy + 6} Q ${fx} ${fy + 13 - i * 2}, ${fx + rw} ${fy + 6}`);
    });
  }

  draw();

  return {
    tick, forceNeutral,
    get engaged() { return engaged; },
    get grinding() { return grinding; },
    get pos() { return { x: pos.x, y: pos.y }; },
  };
})();
