/* Física do trem de força — Mustang GT S550
 * Motor 5.0 V8 Coyote (curva de torque real aproximada), caixa Getrag MT82
 * (relações reais), embreagem com deslizamento e capacidade de torque,
 * afogamento (stall), corte de giro e estouro por "money shift".
 */
window.MSIM = window.MSIM || {};

MSIM.physics = (function () {
  const { clamp } = { clamp: (v, a, b) => Math.min(b, Math.max(a, v)) };

  // curva de torque (rpm -> Nm) do Coyote 5.0 (Gen 2, ~460 cv)
  const TORQUE = [
    [500, 250], [1000, 380], [1500, 420], [2000, 445], [2500, 465],
    [3000, 485], [3500, 505], [4000, 525], [4600, 556], [5000, 550],
    [5500, 540], [6000, 528], [6500, 510], [7000, 480], [7500, 435], [8300, 340],
  ];

  // Getrag MT82: 1ª 3.237 / 2ª 2.104 / 3ª 1.420 / 4ª 1.000 / 5ª 0.810 / 6ª 0.620, ré 3.168
  const GEARS = { '-1': -3.168, 1: 3.237, 2: 2.104, 3: 1.420, 4: 1.000, 5: 0.810, 6: 0.620 };
  const FINAL = 3.55;         // diferencial 3.55:1
  const EFF = 0.90;           // eficiência da transmissão
  const WHEEL_R = 0.34;       // raio do pneu (m)
  const MASS = 1760;          // kg com piloto
  const I_ENG = 0.22;         // inércia do motor (kg·m²)
  const IDLE = 780;           // marcha lenta
  const REDLINE = 7500;       // corte
  const BLOW_RPM = 8050;      // acima disso o motor não sobrevive (valve float)
  const RPM_PER_RADS = 60 / (2 * Math.PI);

  const state = {
    running: false,
    cranking: false,
    blown: false,
    stalled: false,       // acabou de morrer (para mensagem)
    rpm: 0,
    speed: 0,             // m/s (negativo em ré)
    gear: 0,              // 0=N, -1=R, 1..6
    throttle: 0,          // pedal suavizado 0..1
    brake: 0,
    clutch: 0,            // ACOPLAMENTO da embreagem: 1 = pedal solto, 0 = pedal no fundo
    clutchPedal: 0,       // posição do pedal 0..1 (1 = pressionado)
    limiter: false,
    wheelspin: false,
    skidding: false,
    distance: 0,          // metros percorridos (para a estrada)
    slip: 0,
    message: null,        // mensagens para o painel
    _msgT: 0,
  };

  // alvos vindos do teclado
  const input = { throttle: 0, brake: 0, clutchPedal: 0 };

  let crankT = 0;

  function torqueAt(rpm) {
    if (rpm <= TORQUE[0][0]) return TORQUE[0][1];
    for (let i = 1; i < TORQUE.length; i++) {
      if (rpm <= TORQUE[i][0]) {
        const [r0, t0] = TORQUE[i - 1], [r1, t1] = TORQUE[i];
        return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
      }
    }
    return TORQUE[TORQUE.length - 1][1];
  }

  function setMessage(msg, secs = 3) {
    state.message = msg;
    state._msgT = secs;
  }

  function targetRpmFor(gear) {
    return state.speed / WHEEL_R * GEARS[gear] * FINAL * RPM_PER_RADS;
  }

  /* ---- eventos ---- */

  function tryStart() {
    if (state.running) {           // desligar
      state.running = false;
      setMessage('MOTOR DESLIGADO');
      return;
    }
    if (state.blown) {
      setMessage('MOTOR DANIFICADO — PRESSIONE ' + MSIM.config.keyName(MSIM.config.binds.reset) + ' PARA REPARAR', 4);
      return;
    }
    if (state.cranking) return;
    if (state.clutchPedal < 0.85) { // intertravamento real do Mustang
      setMessage('PISE NA EMBREAGEM PARA DAR PARTIDA', 3.5);
      return;
    }
    state.cranking = true;
    state.stalled = false;
    crankT = 0;
    MSIM.audio.startCrank();
  }

  function stall() {
    if (!state.running) return;
    state.running = false;
    state.stalled = true;
    MSIM.audio.stallFx();
    setMessage('O MOTOR MORREU — EMBREAGEM + PARTIDA', 4);
  }

  function blow() {
    state.running = false;
    state.cranking = false;
    state.blown = true;
    MSIM.audio.stopCrank();
    MSIM.audio.blowFx();
    document.getElementById('smoke').classList.add('on');
    setMessage('MOTOR ESTOUROU! (MONEY SHIFT) — ' + MSIM.config.keyName(MSIM.config.binds.reset) + ' PARA REPARAR', 6);
  }

  function reset() {
    state.blown = false;
    state.stalled = false;
    state.running = false;
    state.cranking = false;
    state.rpm = 0;
    state.speed = 0;
    state.gear = 0;
    document.getElementById('smoke').classList.remove('on');
    if (MSIM.shifter) MSIM.shifter.forceNeutral();
    setMessage('VEÍCULO REPARADO', 2.5);
  }

  /* pedido de engate vindo do câmbio: 'ok' | 'grind' */
  function requestEngage(gear) {
    if (gear === 0) { state.gear = 0; return 'ok'; }
    const clutchDown = state.clutchPedal > 0.65;

    if (gear === -1) {
      // ré: só parado e com embreagem — senão é aquele ranger clássico
      if (Math.abs(state.speed) > 0.7 || !clutchDown) return 'grind';
      state.gear = -1;
      return 'ok';
    }

    if (!clutchDown) {
      // sem embreagem só entra se o giro estiver casado (troca "rev-match")
      const tgt = targetRpmFor(gear);
      if (state.running && Math.abs(state.rpm - tgt) < 160 && tgt > 400) {
        state.gear = gear;
        return 'ok';
      }
      return 'grind';
    }

    // sincronizador não consegue casar algo absurdamente fora
    const tgt = targetRpmFor(gear);
    if (tgt > 11500) return 'grind';

    state.gear = gear;
    return 'ok';
  }

  /* ---- laço principal ---- */

  function step(dt) {
    dt = Math.min(dt, 0.05);

    // suavização dos pedais (curso físico)
    state.throttle += clamp(input.throttle - state.throttle, -6 * dt, 4.5 * dt);
    state.brake += clamp(input.brake - state.brake, -7 * dt, 5.5 * dt);
    state.clutchPedal += clamp(input.clutchPedal - state.clutchPedal, -2.2 * dt, 5 * dt);
    state.clutch = clamp(1 - state.clutchPedal, 0, 1);

    // partida
    if (state.cranking) {
      crankT += dt;
      state.rpm = 230 + Math.sin(crankT * 55) * 40 + Math.random() * 25;
      if (crankT > 0.9) {
        state.cranking = false;
        state.running = true;
        state.rpm = 1150;
        MSIM.audio.stopCrank();
        MSIM.audio.catchFx();
      }
    }

    // torque do motor
    let Te = 0;
    let thr = state.throttle;
    if (state.running) {
      // corte de giro (limitador de combustível)
      if (state.rpm > REDLINE) state.limiter = true;
      if (state.limiter) {
        thr = 0;
        if (state.rpm < REDLINE - 250) state.limiter = false;
      }
      const friction = 25 + state.rpm * 0.012;      // freio-motor
      Te = torqueAt(state.rpm) * thr - friction * (1 - thr * 0.35);
      // controle de marcha lenta
      if (thr < 0.06 && state.rpm < IDLE + 150) {
        Te += clamp((IDLE + 40 - state.rpm) * 0.5, 0, 110);
      }
    } else if (!state.cranking) {
      Te = -(18 + state.rpm * 0.03);                // motor desligado sendo arrastado
    }

    // forças externas sobre o carro (arrasto, rolamento, freio)
    const v = state.speed;
    let Fext = -0.62 * v * Math.abs(v);              // arrasto aerodinâmico
    if (Math.abs(v) > 0.05) Fext -= Math.sign(v) * 210; // rolamento
    const Fbrake = state.brake * 13500;
    state.skidding = state.brake > 0.85 && Math.abs(v) > 12;
    if (Math.abs(v) > 0.05) {
      Fext -= Math.sign(v) * Math.min(Fbrake, Math.abs(v) * MASS / dt * 0.9);
    }

    // acoplamento da embreagem: modelo travado/deslizando (estável)
    const engaged = state.gear !== 0 && state.clutch > 0.02;
    const FMAX = 10500;                              // limite de tração (traseira)
    state.wheelspin = false;
    let coupled = false;

    if (engaged) {
      const ratio = GEARS[state.gear] * FINAL;
      const tgt = state.speed / WHEEL_R * ratio * RPM_PER_RADS;
      const slip = state.rpm - tgt;
      state.slip = slip;
      const cap = 950 * state.clutch * state.clutch; // Nm máx. transmissível

      // tenta resolver como sistema travado (motor e rodas juntos)
      if (Math.abs(slip) < 120) {
        const Meff = MASS + I_ENG * ratio * ratio * EFF / (WHEEL_R * WHEEL_R);
        const Feng = Te * ratio * EFF / WHEEL_R;
        const a = (Feng + Fext) / Meff;
        const Tc0 = Te - I_ENG * (a * ratio / WHEEL_R);
        const Fdrive0 = Tc0 * ratio * EFF / WHEEL_R;
        if (Math.abs(Tc0) <= cap && Math.abs(Fdrive0) <= FMAX) {
          coupled = true;
          state.speed += a * dt;
          state.rpm = state.speed / WHEEL_R * ratio * RPM_PER_RADS;
        }
      }

      if (!coupled && !state.cranking) {
        // embreagem patinando: atrito cinético limitado pela capacidade,
        // sem deixar o slip cruzar o zero no mesmo passo (estabilidade)
        let Tc = Math.sign(slip) * cap;
        const TcNoCross = Te + (slip / RPM_PER_RADS) * I_ENG / dt;
        Tc = slip > 0 ? Math.min(Tc, TcNoCross) : Math.max(Tc, TcNoCross);
        let Fdrive = Tc * ratio * EFF / WHEEL_R;
        if (Math.abs(Fdrive) > FMAX) {
          state.wheelspin = state.running && state.throttle > 0.35;
          Fdrive = Math.sign(Fdrive) * FMAX;
        }
        state.rpm += (Te - Tc) / I_ENG * RPM_PER_RADS * dt;
        state.speed += (Fdrive + Fext) / MASS * dt;
      }
    } else {
      state.slip = 0;
      if (!state.cranking) {
        state.rpm += Te / I_ENG * RPM_PER_RADS * dt;
      }
      state.speed += Fext / MASS * dt;
    }

    if (state.rpm < 0) state.rpm = 0;
    if (!state.running && !state.cranking && !engaged) {
      state.rpm = Math.max(0, state.rpm - 1400 * dt);
    }

    if (Math.abs(state.speed) < 0.06 && state.brake > 0.1) state.speed = 0;
    state.distance += Math.abs(state.speed) * dt;

    // morrer / estourar
    if (state.running) {
      if (state.rpm < 500 && engaged && state.clutch > 0.55) stall();
      else if (state.rpm < 330) stall();
    }
    if (state.rpm > BLOW_RPM && !state.blown) blow();

    // mensagens temporárias
    if (state._msgT > 0) {
      state._msgT -= dt;
      if (state._msgT <= 0) state.message = null;
    }
  }

  return { state, input, step, tryStart, reset, requestEngage, targetRpmFor, REDLINE };
})();
