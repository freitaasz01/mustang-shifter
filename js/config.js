/* Configuração de teclas + tela de ajustes */
window.MSIM = window.MSIM || {};

MSIM.config = (function () {
  const DEFAULTS = {
    accelerate: 'KeyW',
    brake:      'KeyS',
    clutch:     'Space',
    horn:       'KeyH',
    ignition:   'KeyE',
    reset:      'KeyR',
  };

  const LABELS = {
    accelerate: 'Acelerar',
    brake:      'Frear',
    clutch:     'Embreagem (segurar)',
    horn:       'Buzina',
    ignition:   'Partida / Desligar',
    reset:      'Reparar / Reiniciar carro',
  };

  const KEY_NAMES = {
    Space: 'ESPAÇO', ShiftLeft: 'SHIFT ESQ', ShiftRight: 'SHIFT DIR',
    ControlLeft: 'CTRL ESQ', ControlRight: 'CTRL DIR', AltLeft: 'ALT ESQ',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Enter: 'ENTER', Tab: 'TAB', Backspace: 'BACKSPACE',
  };

  let binds = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem('msim.binds') || 'null');
    if (saved) binds = { ...DEFAULTS, ...saved };
  } catch (e) { /* ignora storage corrompido */ }

  let volume = 0.8;
  try {
    const v = parseFloat(localStorage.getItem('msim.volume'));
    if (!isNaN(v)) volume = v;
  } catch (e) {}

  let listening = null;    // ação aguardando nova tecla
  let onVolume = null;

  function keyName(code) {
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code.toUpperCase();
  }

  function save() {
    try {
      localStorage.setItem('msim.binds', JSON.stringify(binds));
      localStorage.setItem('msim.volume', String(volume));
    } catch (e) {}
  }

  function actionFor(code) {
    for (const a in binds) if (binds[a] === code) return a;
    return null;
  }

  /* ---------- UI ---------- */

  const elSettings = document.getElementById('settings');
  const elRows = document.getElementById('bind-rows');
  const elVol = document.getElementById('vol');

  function renderRows() {
    elRows.innerHTML = '';
    for (const action in DEFAULTS) {
      const row = document.createElement('div');
      row.className = 'set-row';
      const lab = document.createElement('span');
      lab.className = 'set-label';
      lab.textContent = LABELS[action];
      const btn = document.createElement('button');
      btn.className = 'bind-key';
      btn.textContent = keyName(binds[action]);
      btn.addEventListener('click', () => {
        listening = action;
        renderRows();
        const b = elRows.querySelector(`[data-action="${action}"]`);
        if (b) { b.classList.add('listening'); b.textContent = 'PRESSIONE...'; }
      });
      btn.dataset.action = action;
      if (listening === action) { btn.classList.add('listening'); btn.textContent = 'PRESSIONE...'; }
      row.appendChild(lab);
      row.appendChild(btn);
      elRows.appendChild(row);
    }
  }

  function open()  { renderRows(); elSettings.classList.remove('hidden'); }
  function close() { listening = null; elSettings.classList.add('hidden'); }
  function isOpen() { return !elSettings.classList.contains('hidden'); }

  document.getElementById('btn-settings').addEventListener('click', open);
  document.getElementById('set-close').addEventListener('click', close);
  document.getElementById('set-defaults').addEventListener('click', () => {
    binds = { ...DEFAULTS };
    save();
    renderRows();
  });
  elSettings.addEventListener('click', (e) => { if (e.target === elSettings) close(); });

  elVol.value = Math.round(volume * 100);
  elVol.addEventListener('input', () => {
    volume = elVol.value / 100;
    save();
    if (onVolume) onVolume(volume);
  });

  // captura da tecla nova (fase de captura, antes dos handlers do jogo)
  window.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.code === 'Escape') { listening ? (listening = null, renderRows()) : close(); e.stopPropagation(); return; }
    if (listening) {
      binds[listening] = e.code;
      listening = null;
      save();
      renderRows();
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  return {
    get binds() { return binds; },
    get volume() { return volume; },
    set onVolume(fn) { onVolume = fn; },
    keyName, actionFor, open, close, isOpen,
    isListening: () => !!listening,
    LABELS,
  };
})();
