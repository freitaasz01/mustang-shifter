/* Síntese de áudio em tempo real — assinatura acústica do V8 5.0 "Coyote"
 *
 * O som é gerado fisicamente, não por samples: um banco de osciladores nas
 * ordens do motor (um V8 cross-plane de 4 tempos dispara 4x por rotação, com
 * meias-ordens fortes por causa dos pulsos desiguais de escapamento em cada
 * banco), passando por saturação (waveshaper) e filtros que respondem a
 * carga/RPM. É assim que o ronco muda continuamente com o giro — coisa que
 * um sample estático não faz.
 */
window.MSIM = window.MSIM || {};

MSIM.audio = (function () {
  let ctx = null;
  let master, comp;
  let engine = null;      // nós do motor
  let started = false;

  // ordens do V8 cross-plane (freq = ordem × rotação/s) e ganhos relativos
  const ORDERS = [
    { o: 0.5, g: 0.05 },
    { o: 1,   g: 0.07 },
    { o: 1.5, g: 0.11 },
    { o: 2,   g: 0.48 },   // ordem dominante grave (rumble)
    { o: 2.5, g: 0.24 },   // meia-ordem: o "burble" desigual do cross-plane
    { o: 3,   g: 0.17 },
    { o: 3.5, g: 0.11 },
    { o: 4,   g: 1.00 },   // ordem de ignição (8 cil / 2 por rotação)
    { o: 4.5, g: 0.15 },
    { o: 5,   g: 0.09 },
    { o: 6,   g: 0.14 },
    { o: 8,   g: 0.08 },
  ];

  let noiseBuf = null;

  function makeNoise() {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function noiseSource(loop = true) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = loop;
    return s;
  }

  function shaperCurve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x);
    }
    return c;
  }

  function init() {
    if (started) return;
    started = true;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = makeNoise();

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;

    master = ctx.createGain();
    master.gain.value = MSIM.config.volume;
    comp.connect(master);
    master.connect(ctx.destination);

    buildEngine();
    buildWind();
    buildSkid();
    MSIM.config.onVolume = (v) => master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
  }

  /* ---------------- motor ---------------- */

  function buildEngine() {
    const bus = ctx.createGain();          // soma dos osciladores
    bus.gain.value = 1;

    const shaper = ctx.createWaveShaper(); // saturação -> ronco/rasgado
    shaper.curve = shaperCurve(2.6);
    shaper.oversample = '2x';

    const lp = ctx.createBiquadFilter();   // brilho depende de carga/RPM
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    lp.Q.value = 0.6;

    const body = ctx.createBiquadFilter(); // ressonância de escapamento
    body.type = 'peaking';
    body.frequency.value = 150;
    body.Q.value = 1.1;
    body.gain.value = 7;

    const out = ctx.createGain();          // volume geral do motor
    out.gain.value = 0;

    bus.connect(shaper);
    shaper.connect(lp);
    lp.connect(body);
    body.connect(out);
    out.connect(comp);

    const oscs = ORDERS.map((ord) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 10 * ord.o;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(g);
      g.connect(bus);
      osc.start();
      return { ord, osc, g };
    });

    // rugido de escapamento (ruído filtrado que acompanha o giro)
    const exN = noiseSource();
    const exBP = ctx.createBiquadFilter();
    exBP.type = 'bandpass';
    exBP.frequency.value = 90;
    exBP.Q.value = 0.8;
    const exG = ctx.createGain();
    exG.gain.value = 0;
    exN.connect(exBP); exBP.connect(exG); exG.connect(shaper);
    exN.start();

    // sopro de admissão sob carga
    const inN = noiseSource();
    const inHP = ctx.createBiquadFilter();
    inHP.type = 'bandpass';
    inHP.frequency.value = 1400;
    inHP.Q.value = 0.5;
    const inG = ctx.createGain();
    inG.gain.value = 0;
    inN.connect(inHP); inHP.connect(inG); inG.connect(out);
    inN.start();

    engine = { bus, shaper, lp, body, out, oscs, exBP, exG, inG, lopePhase: 0, lope: 0, popTimer: 0 };
  }

  // chamada a cada frame com o estado da física
  function update(s, dt) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const e = engine;

    // "lope" de marcha lenta: flutuação lenta e irregular típica de V8
    e.lopePhase += dt * (4 + Math.random() * 5);
    const idleness = MSIM.util.clamp(1 - (s.rpm - 650) / 800, 0, 1);
    e.lope += ((Math.random() * 2 - 1) * 0.02 - e.lope) * Math.min(1, dt * 8);
    const lope = 1 + (Math.sin(e.lopePhase) * 0.012 + e.lope) * idleness;

    const f0 = Math.max(0.01, (s.rpm * lope) / 60);   // rotações por segundo
    const audible = s.rpm > 60;

    // carga: acelerando com marcha acoplada soa cheio; freio-motor soa fechado
    const load = s.running ? (0.32 + 0.68 * s.throttle) : 0.25;
    // motor desligado sendo arrastado pelas rodas: só um giro mecânico fraco
    const alive = (s.running || s.cranking) ? 1 : 0.22 * MSIM.util.clamp(s.rpm / 1500, 0, 1);
    const vol = audible ? MSIM.util.clamp(0.16 + s.rpm / 9000, 0, 1) * alive : 0;

    e.out.gain.setTargetAtTime(vol * 0.9, t, 0.03);
    e.lp.frequency.setTargetAtTime(260 + s.rpm * 0.55 + s.throttle * 2600, t, 0.05);

    for (const { ord, osc, g } of e.oscs) {
      osc.frequency.setTargetAtTime(f0 * ord.o, t, 0.016);
      // meias-ordens ganham força em baixo giro (burble), inteiras em cima
      const half = (ord.o % 1) !== 0;
      const bias = half ? MSIM.util.clamp(1.5 - s.rpm / 4500, 0.4, 1.5) : 1;
      g.gain.setTargetAtTime(audible ? ord.g * load * bias * 0.10 : 0, t, 0.03);
    }

    e.exBP.frequency.setTargetAtTime(60 + s.rpm / 14, t, 0.05);
    e.exG.gain.setTargetAtTime(audible ? (0.05 + s.throttle * 0.32) * MSIM.util.clamp(s.rpm / 3000, 0.3, 1.4) : 0, t, 0.05);
    e.inG.gain.setTargetAtTime(s.running ? s.throttle * 0.05 * MSIM.util.clamp(s.rpm / 4000, 0, 1) : 0, t, 0.06);

    // estouros de desaceleração (overrun burble)
    if (s.running && s.throttle < 0.08 && s.rpm > 2800 && s.gear !== 0 && s.clutch > 0.5) {
      e.popTimer -= dt;
      if (e.popTimer <= 0) {
        pop();
        e.popTimer = 0.05 + Math.random() * 0.22;
      }
    } else {
      e.popTimer = 0.1;
    }

    updateWind(s, t);
    updateSkid(s, t, dt);
  }

  function pop() {
    const t = ctx.currentTime;
    const n = noiseSource(false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 130 + Math.random() * 260;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14 + Math.random() * 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05 + Math.random() * 0.05);
    n.connect(bp); bp.connect(g); g.connect(comp);
    n.start(t); n.stop(t + 0.14);
  }

  /* ---------------- vento / pneu ---------------- */

  let wind;
  function buildWind() {
    const n = noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 120;
    const g = ctx.createGain(); g.gain.value = 0;
    n.connect(lp); lp.connect(g); g.connect(comp);
    n.start();
    wind = { lp, g };
  }
  function updateWind(s, t) {
    const v = Math.abs(s.speed);
    wind.lp.frequency.setTargetAtTime(140 + v * 20, t, 0.2);
    // cresce de forma não linear: a 250+ km/h o vento domina de verdade
    const k = Math.min(v / 62, 1.15);
    wind.g.gain.setTargetAtTime(k * k * 0.34, t, 0.2);
  }

  let skid;
  function buildSkid() {
    const n = noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 7;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 9;
    const lfoG = ctx.createGain(); lfoG.gain.value = 420;
    lfo.connect(lfoG); lfoG.connect(bp.frequency);
    lfo.start();
    const g = ctx.createGain(); g.gain.value = 0;
    n.connect(bp); bp.connect(g); g.connect(comp);
    n.start();
    skid = { g };
  }
  let absPhase = 0;
  function updateSkid(s, t, dt) {
    // frenagem forte: o ABS pulsa (chirps curtos), não é cantada contínua
    absPhase += (dt || 0.016) * 9;
    const absPulse = Math.sin(absPhase * Math.PI * 2) > 0.1 ? 1 : 0.12;
    const active = (s.skidding ? 0.22 * absPulse : 0) + (s.wheelspin ? 0.16 : 0);
    skid.g.gain.setTargetAtTime(active, t, active ? 0.02 : 0.12);
  }

  /* ---------------- eventos pontuais ---------------- */

  let crankNodes = null;
  function startCrank() {
    if (!ctx) return;
    stopCrank();
    const t = ctx.currentTime;
    // motor de arranque: zumbido grave + gemido da engrenagem, modulado
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 24;
    const whine = ctx.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 460;
    const wg = ctx.createGain(); wg.gain.value = 0.02;
    const am = ctx.createOscillator();
    am.frequency.value = 13;
    const amG = ctx.createGain(); amG.gain.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0;
    g.gain.setTargetAtTime(0.14, t, 0.03);
    am.connect(amG);
    const gg = ctx.createGain(); gg.gain.value = 1;
    amG.connect(gg.gain);
    osc.connect(gg); whine.connect(wg); wg.connect(gg);
    gg.connect(g); g.connect(comp);
    osc.start(); whine.start(); am.start();
    crankNodes = { osc, whine, am, g };
  }
  function stopCrank() {
    if (!crankNodes) return;
    const t = ctx.currentTime;
    crankNodes.g.gain.setTargetAtTime(0, t, 0.04);
    const c = crankNodes;
    setTimeout(() => { try { c.osc.stop(); c.whine.stop(); c.am.stop(); } catch (e) {} }, 300);
    crankNodes = null;
  }

  function thump(freq, gain, dur) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * 0.4), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(comp);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function clunk() { // engate de marcha
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = noiseSource(false);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.10, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(lp); lp.connect(g); g.connect(comp);
    n.start(t); n.stop(t + 0.08);
    thump(90, 0.06, 0.07);
  }

  let grindNodes = null;
  function setGrind(on) {
    if (!ctx) return;
    if (on && !grindNodes) {
      const t = ctx.currentTime;
      const n = noiseSource();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 2900; bp.Q.value = 3.5;
      const am = ctx.createOscillator();
      am.type = 'square';
      am.frequency.value = 34;
      const amG = ctx.createGain(); amG.gain.value = 0.5;
      const vca = ctx.createGain(); vca.gain.value = 0.6;
      am.connect(amG); amG.connect(vca.gain);
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.16, t, 0.02);
      n.connect(bp); bp.connect(vca); vca.connect(g); g.connect(comp);
      n.start(); am.start();
      grindNodes = { n, am, g };
    } else if (!on && grindNodes) {
      const t = ctx.currentTime;
      grindNodes.g.gain.setTargetAtTime(0, t, 0.03);
      const gr = grindNodes;
      setTimeout(() => { try { gr.n.stop(); gr.am.stop(); } catch (e) {} }, 250);
      grindNodes = null;
    }
  }

  function stallFx() {
    if (!ctx) return;
    thump(70, 0.20, 0.30);
    setTimeout(() => thump(55, 0.12, 0.25), 140);
  }

  function blowFx() {
    if (!ctx) return;
    const t = ctx.currentTime;
    thump(50, 0.9, 0.7);
    const n = noiseSource(false);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    n.connect(lp); lp.connect(g); g.connect(comp);
    n.start(t); n.stop(t + 1);
    // ferragem batendo
    for (let i = 0; i < 6; i++) {
      setTimeout(() => thump(180 + Math.random() * 320, 0.07, 0.09), 120 + i * 90 + Math.random() * 60);
    }
  }

  let hornNodes = null;
  function setHorn(on) {
    if (!ctx) return;
    if (on && !hornNodes) {
      const t = ctx.currentTime;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.13, t, 0.012);
      const bp = ctx.createBiquadFilter();
      bp.type = 'peaking'; bp.frequency.value = 900; bp.Q.value = 0.8; bp.gain.value = 6;
      const oscs = [400, 500].map((f) => {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const og = ctx.createGain(); og.gain.value = 0.5;
        const vib = ctx.createOscillator();
        vib.frequency.value = 11;
        const vg = ctx.createGain(); vg.gain.value = 3.5;
        vib.connect(vg); vg.connect(o.frequency);
        o.connect(og); og.connect(bp);
        o.start(); vib.start();
        return { o, vib };
      });
      bp.connect(g); g.connect(comp);
      hornNodes = { oscs, g };
    } else if (!on && hornNodes) {
      const t = ctx.currentTime;
      hornNodes.g.gain.setTargetAtTime(0, t, 0.03);
      const h = hornNodes;
      setTimeout(() => h.oscs.forEach(({ o, vib }) => { try { o.stop(); vib.stop(); } catch (e) {} }), 250);
      hornNodes = null;
    }
  }

  function catchFx() { // motor "pegando" na partida
    if (!ctx) return;
    thump(85, 0.25, 0.35);
  }

  function setPaused(on) {
    if (!ctx) return;
    if (on && ctx.state === 'running') ctx.suspend();
    else if (!on && ctx.state === 'suspended') ctx.resume();
  }

  return {
    init, update, setPaused,
    startCrank, stopCrank, catchFx,
    clunk, setGrind, stallFx, blowFx, setHorn,
    get ready() { return !!ctx; },
  };
})();

/* utilitários compartilhados */
MSIM.util = {
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
  lerp: (a, b, t) => a + (b - a) * t,
};
