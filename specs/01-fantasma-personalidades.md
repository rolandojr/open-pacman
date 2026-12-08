# SPEC 01 — Cuatro fantasmas con personalidad propia

> **Estado:** Implementado  
> **Depende de:** ninguna
> **Fecha:** 2026-12-08
> **Objetivo:** Sustituir los 2 fantasmas actuales por los 4 clásicos (blinky, pinky,
> inky, clyde) con personalidades distintas — blinky persigue agresivamente — más ciclos
> scatter/chase y salida escalonada de la pocilga.

## Por qué existe esta spec

El juego funciona con 2 fantasmas de relleno (`hunter` greedy y `random`). La gracia de
Pac-Man no es que te persigan: es que 4 cazadores asimétricos te empujan hacia el tercero.
`render.js` ya define los 4 colores clásicos; falta la IA que los diferencie.

## Alcance

**In:**

- 4 fantasmas con `kind` clásico: `blinky`, `pinky`, `inky`, `clyde` (sustituyen a
  `hunter`/`random`).
- Personalidades clásicas en chase:
  - `blinky`: objetivo = celda de Pac-Man (persecución agresiva).
  - `pinky`: objetivo = 4 celdas delante de la dirección en que mira Pac-Man (emboscada).
  - `inky`: objetivo = punto 2 celdas delante de Pac-Man "doblado" respecto a blinky
    (flanqueo).
  - `clyde`: persigue si su distancia a Pac-Man es > 8 celdas; si no, se retira a su
    esquina.
- Ciclo global scatter/chase: 420 ticks (~7s) scatter → 1200 ticks (~20s) chase; tras
  4 ciclos completos, chase permanente. Los fantasmas activos dan media vuelta al
  cambiar de modo.
- Salida escalonada de la pocilga: blinky nace fuera; pinky sale de inmediato, inky a los
  ~3s, clyde a los ~6s. Mientras esperan, oscilan arriba/abajo dentro de la pocilga.
- Al perder una vida, todos vuelven a la pocilga y el escalonado y el ciclo de modos se
  reinician.
- Esquinas de scatter por fantasma (objetivos fuera del tablero, como el arcade).
- Desempate de dirección clásico: up > left > down > right.
- La puerta (`-`) pasa a bloquear también a los fantasmas activos; solo se atraviesa
  durante la salida dirigida.

**Out of scope (para specs futuras):**

- Power pellets y modo asustado (fantasmas azules comestibles, ojos de regreso).
- Efecto Elroy (aceleración de blinky al quedar pocos dots).
- Bug histórico de overflow de pinky/inky (apuntar 4 arriba extra): no se replica.
- Velocidades distintas por fantasma.
- Frutas, niveles múltiples, delta-time para pantallas de 120Hz.

## Modelo de datos

```js
// maze.js — nuevos datos exportados
const SCATTER_CORNERS = {
  blinky: { x: 25, y: -3 },  // arriba-derecha (fuera del tablero; solo es objetivo)
  pinky:  { x: 2,  y: -3 },  // arriba-izquierda
  inky:   { x: 27, y: 32 },  // abajo-derecha
  clyde:  { x: 0,  y: 32 },  // abajo-izquierda
};

const GHOST_STARTS = [
  { x: 13, y: 11, kind: 'blinky' }, // fuera, sobre la puerta
  { x: 13, y: 14, kind: 'pinky' },
  { x: 12, y: 14, kind: 'inky' },
  { x: 15, y: 14, kind: 'clyde' },
];
```

```js
// game.js — constantes de ritmo (ticks de frame, asumiendo ~60fps como el resto del juego)
const SCATTER_TICKS = 420;   // ~7s
const CHASE_TICKS = 1200;    // ~20s
const MODE_CYCLES = 4;       // después: chase permanente
const PEN_EXIT_TICKS = { pinky: 0, inky: 180, clyde: 360 };

// Estado global añadido a game (createGame y resetPositions lo ponen a cero)
//   game.tick, game.mode ('scatter' | 'chase'), game.modeTicks, game.cycleIndex

// Estado por fantasma añadido a cada g
//   g.status: 'pen' | 'exiting' | 'active'   (blinky nace 'active')
//   g.exitTick: PEN_EXIT_TICKS[ g.kind ]

// Objetivos de chase (celdas redondeadas de pacman/pacman.dir)
//   blinky: pacman
//   pinky:  pacman + 4 * DIRS[ pacman.dir ]
//   inky:   2 * ( pacman + 2 * DIRS[ pacman.dir ] ) - blinky
//   clyde:  pacman si dist > 8, si no SCATTER_CORNERS.clyde
// Objetivo en scatter: SCATTER_CORNERS[ g.kind ]
```

Convenciones heredadas: celdas `( x, y )` con origen arriba-izquierda; velocidades en
celdas/frame; el movimiento greedy elige la dirección válida (sin 180º) que minimiza la
distancia Manhattan al objetivo, con desempate up > left > down > right.

## Plan de implementación

1. **Datos en `maze.js` + cableado en `game.js`.** `GHOST_STARTS` pasa a 4 entradas con
   kinds clásicos y se exporta `SCATTER_CORNERS`. `decideGhost` usa rama `blinky` (lógica
   greedy actual de `hunter`); pinky/inky/clyde caen de momento a la rama aleatoria.
   Prueba manual: abrir `src/index.html` y ver 4 fantasmas de 4 colores; solo el rojo
   persigue.
2. **Personalidades completas en chase (`game.js`).** Objetivos por kind según el modelo
   de datos, desempate up > left > down > right, y blinky se busca por `kind` (no por
   índice) para el cálculo de inky. Se elimina la rama aleatoria.
   Prueba manual: pinky corta el paso hacia donde miras; clyde se aleja al acercarte.
3. **Ciclos scatter/chase (`game.js`).** `game.tick` avanza en `update`; el modo global
   alterna 420/1200 ticks con `MODE_CYCLES` ciclos y luego queda chase permanente; en
   scatter cada fantasma apunta a su esquina; al cambiar de modo, los activos invierten
   dirección con `OPPOSITE`.
   Prueba manual: al arrancar se retiran a las esquinas ~7s, luego atacan ~20s; a la
   cuarta ronda ya no se retiran más.
4. **Pocilga escalonada (`game.js`).** Estados `pen`/`exiting`/`active` por fantasma:
   oscilación vertical en `pen`, salida dirigida en `exiting` (alinea su `x` a 13, sube
   atravesando la puerta hasta `( 13, 11 )`), comportamiento normal en `active`. La
   puerta bloquea a los activos (`isWall` trata `3` como muro para todos; `exiting` se
   mueve dirigido y no consulta `canMove`). `resetPositions` reasigna celdas de
   `GHOST_STARTS`, `status`, `exitTick` y reinicia `tick`/modo/ciclo.
   Prueba manual: blinky fuera, pinky inmediato, inky ~3s, clyde ~6s; pierde una vida y
   el escalonado se repite igual.

## Criterios de aceptación

- [ ] Desde el arranque se ven 4 fantasmas: rojo, cian, rosa y naranja.
- [ ] Blinky (rojo) persigue a Pac-Man por el camino más corto durante chase.
- [ ] Pinky (rosa) se dirige a 4 celdas delante de donde mira Pac-Man, no a su posición
      actual.
- [ ] Inky (cian) flanquea: su rumbo depende de la posición de blinky y converge desde
      otro ángulo.
- [ ] Clyde (naranja) persigue a más de 8 celdas y se retira a su esquina a 8 o menos.
- [ ] Los fantasmas se retiran a sus esquinas ~7s y atacan ~20s, 4 ciclos; después
      atacan sin parar.
- [ ] Al cambiar de modo, los fantasmas activos dan media vuelta.
- [ ] Salida escalonada: blinky fuera, pinky inmediato, inky ~3s, clyde ~6s; mientras
      esperan oscilan en la pocilga. Se repite igual tras perder una vida.
- [ ] Ningún fantasma activo re-entra a la pocilga por la puerta.
- [ ] Una partida completa (ganar, perder, reiniciar) no lanza errores en la consola.

## Decisiones

- **Sí:** personalidades clásicas del arcade; los 4 colores de `render.js` ya coinciden.
- **No:** modo asustado y power pellets. Requiere tocar `maze.js`, puntuación y vuelta de
  ojos: merece su propia spec.
- **Sí:** alternancia scatter/chase 7s/20s con 4 ciclos y luego chase permanente, como el
  original: la partida se endurece sola.
- **Sí:** nombres clásicos `blinky`/`pinky`/`inky`/`clyde`; sustituyen a `hunter`/`random`.
- **Sí:** misma velocidad para los 4 (`GHOST_SPEED = 0.1`); la diferencia está en el
  objetivo, no en la velocidad.
- **No:** efecto Elroy. Complejidad extra sin gran valor jugable ahora.
- **Sí:** salida escalonada 0/3/6s con oscilación en espera, reiniciada al perder vida.
- **No:** replicar el bug de overflow de pinky/inky. Queremos comportamiento racional.
- **Sí:** puerta transitable solo durante `exiting`. Antes cualquier fantasma podía
  meterse en la pocilga y deambular ahí.
- **Sí:** tiempos en ticks de frame asumiendo ~60fps, coherente con cómo se mueve ya todo
  el juego.

## Riesgos

| Riesgo | Mitigación |
| ------ | ---------- |
| Pantallas de 120Hz duplican la velocidad (limitación preexistente) | Aceptado y registrado; un futuro delta-time toca todo el movimiento y va en otra spec. |
| El objetivo de inky depende de blinky: acoplamiento al orden de `GHOST_STARTS` | Buscar a blinky por `kind`, nunca por índice. |

## Lo que **no** entra en esta spec

- Modo asustado, power pellets y fantasmas comestibles.
- Efecto Elroy y velocidades distintas por fantasma.
- Bug de overflow de pinky/inky.
- Frutas, niveles múltiples y delta-time.

Cada una de ellas, si llega, va en su propia spec.
