# 🐎 Mustang GT — Simulador de Câmbio Manual

Simulador de direção de um **Ford Mustang GT 5.0 V8** focado na experiência do
**câmbio manual de 6 marchas**, direto no navegador — sem instalação, sem
dependências, sem build.

**Como usar:** abra o `index.html` em qualquer navegador moderno (Chrome, Edge,
Firefox) e clique em **ENTRAR NO CARRO**.

---

## A experiência

Você está sentado no banco do motorista, ao entardecer, numa rodovia aberta:
painel com conta-giros e velocímetro analógicos estilo S550 ("REVOLUTIONS PER
MINUTE" / "GROUND SPEED"), volante à frente, console central com a alavanca de
câmbio de verdade — e o ronco do V8 respondendo a cada toque no acelerador.

### Controles (todos remapeáveis na tela ⚙ CONTROLES ou tecla `Esc`)

| Comando | Tecla padrão |
|---|---|
| Acelerar | `W` |
| Frear | `S` |
| Embreagem (segurar) | `ESPAÇO` |
| Partida / Desligar | `E` |
| Buzina | `H` |
| Reparar / Reiniciar | `R` |
| **Trocar de marcha** | **Mouse: clique na manopla, segure e arraste** |

### O câmbio (6 marchas + ré, igual ao padrão gravado na manopla)

```
 1   3   5
 |   |   |
 +---+---+---+   ← corredor do neutro (a mola centra entre 3ª e 4ª)
 |   |   |   |
 2   4   6   R   ← ré: empurre firme à direita (trava) e para baixo
```

- A alavanca se move **apenas pelas gates**: corredor do neutro na horizontal,
  pernas verticais para cada marcha, com funil de entrada e paredes.
- Solte o mouse fora de um engate e a **mola devolve a alavanca ao centro**
  (com o balanço amortecido de uma alavanca de verdade).
- A **ré tem trava**: exige empurrar firme além da 6ª, com o carro parado e a
  embreagem no fundo — senão é aquele ranger clássico.
- **Sem embreagem não engata**: o sincronizador bloqueia a alavanca no meio do
  curso e você ouve (e sente, pela vibração) a grinda — a menos que você case o
  giro perfeitamente (troca com rev-match é possível!).

### O motor morre — e estoura — como um de verdade

- Partida exige **embreagem no fundo** (intertravamento real do Mustang).
- Soltar a embreagem em giro baixo, sair em marcha alta ou parar engatado
  **afoga o motor** ("O MOTOR MORREU").
- Corte de combustível a **7.500 rpm**.
- **Money shift** (reduzir para uma marcha curta demais em alta velocidade)
  arrasta o motor acima do limite mecânico → **o motor estoura**, com direito a
  fumaça, luz de injeção piscando e a tecla de reparo para recomeçar.

## O som

Nenhum sample: o áudio é **sintetizado em tempo real** (Web Audio API)
modelando a assinatura acústica do V8 Coyote *cross-plane*:

- Banco de osciladores nas **ordens do motor** (2ª, 4ª dominantes e as
  meias-ordens — 2.5ª, 3.5ª… — que dão o "burble" desigual típico de V8
  americano), com saturação e filtros que respondem a giro e carga;
- Lope irregular na marcha lenta;
- Rugido de escapamento e sopro de admissão sob carga;
- **Estouros na desaceleração** (overrun burble) ao tirar o pé em giro alto;
- Motor de arranque, engate ("clunk"), ranger de sincronizador, buzina de dois
  tons, cantada de pneu e ruído de vento — tudo procedural.

## A física

Simulação de trem de força a 60 fps com números reais:

- **Curva de torque** do Coyote 5.0 (~460 cv, 556 Nm @ 4.600 rpm);
- **Relações da Getrag MT82**: 3.237 / 2.104 / 1.420 / 1.000 / 0.810 / 0.620,
  ré 3.168, diferencial 3.55;
- **Embreagem com modelo travado/deslizando** (capacidade de torque limitada,
  estável numericamente) — dá para queimar embreagem, patinar pneu na 1ª e
  sentir o "bite point";
- Massa, arrasto aerodinâmico, resistência de rolamento e limite de tração
  do eixo traseiro (1ª marcha inteira patinando em aceleração total, como o
  carro real);
- Confere: 1ª marcha até ~84 km/h no corte, exatamente como no Mustang GT.

## Estrutura

```
index.html        estrutura da cabine e telas
css/style.css     cockpit (painel, console, A-pillars, telas)
js/config.js      teclas remapeáveis (localStorage) + tela de configuração
js/audio.js       síntese do V8 e efeitos (Web Audio API)
js/physics.js     motor, embreagem, transmissão, veículo
js/shifter.js     alavanca arrastável (gates, mola, trava da ré, grinda)
js/road.js        para-brisa: rodovia pseudo-3D ao entardecer (canvas)
js/hud.js         conta-giros, velocímetro, display, volante
js/main.js        laço principal e entrada de teclado
```

> Nota: sons gravados do carro são material protegido; a síntese procedural
> reproduz a assinatura física do V8 (ordem de ignição, harmônicas, pulsos de
> escapamento) e responde continuamente ao RPM — algo que um sample fixo não
> faz. Quem quiser pode trocar o sintetizador por seus próprios samples.
