/* Painel de instrumentos estilo Mustang S550:
 * conta-giros e velocímetro analógicos ("REVOLUTIONS PER MINUTE" /
 * "GROUND SPEED", como no carro real), display central com marcha,
 * velocidade digital, mensagens e luzes de advertência. Também desenha
 * o volante.
 */
window.MSIM = window.MSIM || {};

MSIM.hud = (function () {
  const NS = 'http://www.w3.org/2000/svg';
  const cluster = document.getElementById('cluster');

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  const svg = el('svg', { viewBox: '0 0 640 300' });
  cluster.appendChild(svg);

  svg.innerHTML = `
  <defs>
    <radialGradient id="g-dial" cx="50%" cy="42%" r="66%">
      <stop offset="0%" stop-color="#101318"/>
      <stop offset="78%" stop-color="#0a0c10"/>
      <stop offset="100%" stop-color="#05060a"/>
    </radialGradient>
    <linearGradient id="g-bezel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#565d6b"/>
      <stop offset="45%" stop-color="#20242d"/>
      <stop offset="70%" stop-color="#3c424e"/>
      <stop offset="100%" stop-color="#15181f"/>
    </linearGradient>
    <linearGradient id="g-lcd" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0a1420"/>
      <stop offset="100%" stop-color="#050a12"/>
    </linearGradient>
    <filter id="f-glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="2.4" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>`;

  /* ---------- mostradores ---------- */

  // ângulos: agulha varre de -210° (mín) a +30° (máx), padrão Mustang
  const A0 = -210, A1 = 30;

  function dial(cx0, cy0, r, opts) {
    const g = el('g', {}, svg);
    el('circle', { cx: cx0, cy: cy0, r: r + 12, fill: 'url(#g-bezel)' }, g);
    el('circle', { cx: cx0, cy: cy0, r: r + 4, fill: '#04050a' }, g);
    el('circle', { cx: cx0, cy: cy0, r: r, fill: 'url(#g-dial)', stroke: '#1c212c', 'stroke-width': 1 }, g);

    const range = opts.max - opts.min;
    const ang = (v) => (A0 + (v - opts.min) / range * (A1 - A0)) * Math.PI / 180;

    // arco vermelho (zona de corte)
    if (opts.redFrom !== undefined) {
      const steps = 30;
      let d = '';
      for (let i = 0; i <= steps; i++) {
        const v = opts.redFrom + (opts.max - opts.redFrom) * i / steps;
        const a = ang(v);
        const x = cx0 + Math.cos(a) * (r - 7), y = cy0 + Math.sin(a) * (r - 7);
        d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
      }
      el('path', { d, fill: 'none', stroke: '#c22a2a', 'stroke-width': 5, opacity: 0.9 }, g);
    }

    // ticks + numerais
    for (let v = opts.min; v <= opts.max + 1e-6; v += opts.minor) {
      const a = ang(v);
      const major = Math.abs(v / opts.major - Math.round(v / opts.major)) < 1e-6;
      const r1 = r - 4, r2 = r - (major ? 16 : 9);
      el('line', {
        x1: cx0 + Math.cos(a) * r1, y1: cy0 + Math.sin(a) * r1,
        x2: cx0 + Math.cos(a) * r2, y2: cy0 + Math.sin(a) * r2,
        stroke: major ? '#e8ecf4' : '#8a93a5', 'stroke-width': major ? 2.6 : 1.2,
      }, g);
      if (major) {
        const rt = r - 30;
        const t = el('text', {
          x: cx0 + Math.cos(a) * rt, y: cy0 + Math.sin(a) * rt + 5,
          fill: '#e8ecf4', 'font-size': r * 0.155, 'text-anchor': 'middle',
          'font-family': 'Arial, sans-serif', 'font-weight': '600',
        }, g);
        t.textContent = opts.labelScale ? String(Math.round(v / opts.labelScale)) : String(v);
      }
    }

    // rótulos estilo Mustang
    const lab = el('text', {
      x: cx0, y: cy0 - r * 0.38, fill: '#98a2b5', 'font-size': r * 0.085,
      'text-anchor': 'middle', 'letter-spacing': '2', 'font-family': 'Arial, sans-serif',
    }, g);
    lab.textContent = opts.label;
    const lab2 = el('text', {
      x: cx0, y: cy0 + r * 0.52, fill: '#6d7789', 'font-size': r * 0.085,
      'text-anchor': 'middle', 'letter-spacing': '2', 'font-family': 'Arial, sans-serif',
    }, g);
    lab2.textContent = opts.sub;

    // agulha
    const needle = el('g', {}, g);
    el('polygon', {
      points: `${-r * 0.14},0 ${r - 20},-3 ${r - 14},0 ${r - 20},3`,
      fill: '#ff7b1c', filter: 'url(#f-glow)',
    }, needle);
    el('circle', { cx: 0, cy: 0, r: r * 0.11, fill: '#22262f', stroke: '#4a5160', 'stroke-width': 2 }, needle);

    return {
      set(v) {
        const a = A0 + (Math.min(Math.max(v, opts.min), opts.max * 1.01) - opts.min) / range * (A1 - A0);
        needle.setAttribute('transform', `translate(${cx0},${cy0}) rotate(${a})`);
      },
    };
  }

  const tach = dial(150, 150, 128, {
    min: 0, max: 8000, minor: 250, major: 1000, labelScale: 1000,
    redFrom: 7000, label: 'REVOLUTIONS', sub: 'PER MINUTE  ×1000',
  });
  const speedo = dial(490, 150, 128, {
    min: 0, max: 280, minor: 10, major: 40,
    label: 'GROUND SPEED', sub: 'KM/H',
  });

  /* ---------- display central ---------- */

  const lcd = el('g', {}, svg);
  el('rect', { x: 268, y: 60, width: 104, height: 180, rx: 8, fill: 'url(#g-lcd)', stroke: '#1c2534', 'stroke-width': 2 }, lcd);
  const gearTxt = el('text', {
    x: 320, y: 148, fill: '#dfe9fb', 'font-size': 62, 'text-anchor': 'middle',
    'font-family': 'Arial, sans-serif', 'font-weight': '700', filter: 'url(#f-glow)',
  }, lcd);
  gearTxt.textContent = 'N';
  const gearLab = el('text', {
    x: 320, y: 168, fill: '#5b6880', 'font-size': 11, 'text-anchor': 'middle', 'font-family': 'Arial',
  }, lcd);
  gearLab.textContent = 'MARCHA';
  const spdTxt = el('text', {
    x: 320, y: 205, fill: '#9fb6da', 'font-size': 26, 'text-anchor': 'middle',
    'font-family': 'Arial, sans-serif', 'font-weight': '600',
  }, lcd);
  spdTxt.textContent = '0';
  const spdLab = el('text', {
    x: 320, y: 222, fill: '#5b6880', 'font-size': 10, 'text-anchor': 'middle', 'font-family': 'Arial',
  }, lcd);
  spdLab.textContent = 'km/h';

  // luzes de advertência (badges estilo painel)
  function lamp(x, txt, color) {
    const g = el('g', {}, lcd);
    el('rect', { x: x - 15, y: 74, width: 30, height: 14, rx: 3, fill: 'none', stroke: color, 'stroke-width': 1.2 }, g);
    const t = el('text', {
      x, y: 84.5, fill: color, 'font-size': 8.5, 'text-anchor': 'middle',
      'font-family': 'Arial', 'font-weight': '700', 'letter-spacing': '0.5',
    }, g);
    t.textContent = txt;
    return g;
  }
  const lampOil = lamp(288, 'OIL', '#e05540');
  const lampBat = lamp(322, 'BAT', '#e05540');
  const lampEng = lamp(354, 'ENG', '#ffb340');

  // linha de mensagens (abaixo dos mostradores)
  const msgBg = el('rect', { x: 90, y: 258, width: 460, height: 30, rx: 6, fill: 'rgba(8,12,20,.9)', stroke: '#1c2534', opacity: 0 }, svg);
  const msgTxt = el('text', {
    x: 320, y: 278, fill: '#ffcf7a', 'font-size': 15, 'text-anchor': 'middle',
    'font-family': 'Arial, sans-serif', 'letter-spacing': '1',
  }, svg);

  /* ---------- volante ---------- */

  const wheel = document.getElementById('wheel');
  wheel.innerHTML = `
  <defs>
    <radialGradient id="g-rim" cx="50%" cy="45%" r="60%">
      <stop offset="70%" stop-color="#14161c"/>
      <stop offset="88%" stop-color="#23262f"/>
      <stop offset="100%" stop-color="#0b0d12"/>
    </radialGradient>
    <radialGradient id="g-hub" cx="45%" cy="38%" r="70%">
      <stop offset="0%" stop-color="#262a33"/>
      <stop offset="100%" stop-color="#0d0f14"/>
    </radialGradient>
  </defs>
  <g id="wheel-rot">
    <circle cx="250" cy="250" r="235" fill="none" stroke="url(#g-rim)" stroke-width="42"/>
    <circle cx="250" cy="250" r="235" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="6"/>
    <!-- raios -->
    <path d="M 62 280 L 180 262 L 200 292 L 78 318 Z" fill="url(#g-hub)"/>
    <path d="M 438 280 L 320 262 L 300 292 L 422 318 Z" fill="url(#g-hub)"/>
    <path d="M 228 300 L 272 300 L 282 430 L 218 430 Z" fill="url(#g-hub)"/>
    <!-- centro -->
    <circle cx="250" cy="285" r="72" fill="url(#g-hub)" stroke="#2c313c" stroke-width="3"/>
    <!-- pônei em silhueta -->
    <g transform="translate(250,285) scale(1.05)" fill="#c8cfdb">
      <path d="M -34 6 C -28 -2 -20 -8 -10 -10 C -2 -12 4 -14 10 -12 C 14 -16 20 -18 24 -16
               L 22 -10 C 28 -8 32 -2 30 4 C 26 10 16 12 6 12 L -8 12 C -18 12 -28 12 -34 6 Z"/>
    </g>
  </g>`;
  const wheelRot = wheel.querySelector('#wheel-rot');

  /* ---------- relógio da central ---------- */
  const clock = document.getElementById('ics-clock');
  setInterval(() => {
    const d = new Date();
    clock.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }, 1000);

  /* ---------- atualização ---------- */

  const GEAR_NAMES = { '-1': 'R', 0: 'N', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6' };
  let wobble = 0;

  function update(st, dt) {
    // agulhas com micro-tremor realista
    wobble += dt * 30;
    const jitter = st.running ? Math.sin(wobble) * (14 + st.rpm * 0.004) : 0;
    tach.set(st.rpm + jitter);
    speedo.set(Math.abs(st.speed) * 3.6);
    spdTxt.textContent = String(Math.round(Math.abs(st.speed) * 3.6));

    gearTxt.textContent = GEAR_NAMES[st.gear];
    gearTxt.setAttribute('fill', st.gear === 0 ? '#8fa0bd' : (st.gear === -1 ? '#ffb28a' : '#dfe9fb'));

    const off = !st.running && !st.cranking;
    lampOil.setAttribute('opacity', off ? 1 : 0.07);
    lampBat.setAttribute('opacity', off ? 1 : 0.07);
    lampEng.setAttribute('opacity', st.blown ? (Math.sin(wobble * 0.3) > 0 ? 1 : 0.15) : 0.07);

    if (st.message) {
      msgBg.setAttribute('opacity', 1);
      msgTxt.textContent = st.message;
    } else {
      msgBg.setAttribute('opacity', 0);
      msgTxt.textContent = '';
    }

    // vibração do volante
    const amp = st.running ? 0.25 + st.rpm / 9000 : 0;
    wheelRot.setAttribute('transform',
      `rotate(${Math.sin(wobble * 0.9) * amp} 250 250)`);
  }

  return { update };
})();
