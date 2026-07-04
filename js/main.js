/* Laço principal: entrada de teclado (com teclas remapeáveis),
 * física -> áudio -> painel -> estrada -> câmbio, a 60 fps.
 */
window.MSIM = window.MSIM || {};

(function () {
  const P = MSIM.physics;
  const keys = new Set();
  let hornOn = false;
  let entered = false;

  /* ---------- overlay inicial ---------- */

  const boot = document.getElementById('boot');
  const bootKeys = document.getElementById('boot-keys');

  function renderBootKeys() {
    const b = MSIM.config.binds;
    const L = MSIM.config.LABELS;
    bootKeys.innerHTML = '';
    for (const action of ['accelerate', 'brake', 'clutch', 'ignition', 'horn', 'reset']) {
      const lab = document.createElement('span');
      lab.textContent = L[action];
      const kbd = document.createElement('kbd');
      kbd.textContent = MSIM.config.keyName(b[action]);
      bootKeys.appendChild(lab);
      bootKeys.appendChild(kbd);
    }
    const lab = document.createElement('span');
    lab.textContent = 'Trocar de marcha';
    const kbd = document.createElement('kbd');
    kbd.textContent = 'MOUSE (arrastar)';
    bootKeys.appendChild(lab);
    bootKeys.appendChild(kbd);
  }
  renderBootKeys();

  document.getElementById('boot-enter').addEventListener('click', () => {
    MSIM.audio.init();
    boot.classList.add('off');
    entered = true;
    P.state.message = 'PISE NA EMBREAGEM E DÊ A PARTIDA (' +
      MSIM.config.keyName(MSIM.config.binds.clutch) + ' + ' +
      MSIM.config.keyName(MSIM.config.binds.ignition) + ')';
    P.state._msgT = 6;
  });

  /* ---------- teclado ---------- */

  window.addEventListener('keydown', (e) => {
    if (MSIM.config.isOpen()) return;                 // tela de config captura
    if (e.code === 'Escape') { MSIM.config.open(); return; }
    if (keys.has(e.code)) { e.preventDefault(); return; }
    keys.add(e.code);

    const action = MSIM.config.actionFor(e.code);
    if (!action) return;
    e.preventDefault();
    if (!entered) return;

    switch (action) {
      case 'ignition': P.tryStart(); break;
      case 'reset':    P.reset(); break;
      case 'horn':
        if (!hornOn) { hornOn = true; MSIM.audio.setHorn(true); }
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    const action = MSIM.config.actionFor(e.code);
    if (action === 'horn' && hornOn) {
      hornOn = false;
      MSIM.audio.setHorn(false);
    }
  });

  window.addEventListener('blur', () => {
    keys.clear();
    if (hornOn) { hornOn = false; MSIM.audio.setHorn(false); }
  });

  function pollHeld() {
    const b = MSIM.config.binds;
    P.input.throttle   = keys.has(b.accelerate) ? 1 : 0;
    P.input.brake      = keys.has(b.brake) ? 1 : 0;
    P.input.clutchPedal = keys.has(b.clutch) ? 1 : 0;
  }

  /* ---------- laço ---------- */

  let last = performance.now();
  let wasPaused = false;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    // menu de configuração aberto = jogo pausado (física, áudio e cena congelam)
    const paused = MSIM.config.isOpen();
    if (paused !== wasPaused) {
      wasPaused = paused;
      MSIM.audio.setPaused(paused);
    }

    if (!paused) {
      if (entered) pollHeld();
      P.step(dt);
      if (MSIM.audio.ready) MSIM.audio.update(P.state, dt);
      MSIM.hud.update(P.state, dt);
      MSIM.road.update(P.state, dt);
      MSIM.shifter.tick(dt);
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // exposto para depuração/testes
  window.SIM = { physics: P, config: MSIM.config, shifter: MSIM.shifter };
})();
