# SPEC 03 — Power pellets y modo asustado

> **Estado:** Implementado  
> **Depende de:** SPEC 01, SPEC 02  
> **Fecha:** 2026-12-08  
> **Objetivo:** Añadir los cuatro power pellets clásicos que, al comerlos,
> asustan a los fantasmas durante ~6s — se vuelven azules, lentos y comestibles
> (cadena 200/400/800/1600) y los comidos regresan como ojos a la pocilga.

## Por qué existe esta spec

SPEC 01 y SPEC 02 aplazaron explícitamente "modo asustado, power pellets y
ojos de regreso a la pocilga". Esta spec recoge exactamente ese paquete
diferido: sin él, las pastillas serían solo dots caros y el jugador nunca
pasaría de presa a cazador.

## Alcance

**In:**

- 4 power pellets en las posiciones clásicas `( 1, 3 )`, `( 26, 3 )`,
  `( 1, 23 )`, `( 26, 23 )` — tile nuevo `'o'` (valor 4) en `MAZE_STR`.
- Comer un pellet: +50 pts, `dotsRemaining--` y modo asustado durante
  `FRIGHTENED_TICKS = 360` (~6s). Comer otro pellet lo reinicia a 360.
- Modo asustado: los fantasmas activos dan media vuelta, se pintan azules,
  van a mitad de velocidad (`0.05`) y giran de forma pseudoaleatoria en cada
  intersección. Los que están en la pocilga (`pen`/`exiting`) también se
  pintan azules, pero no son comestibles hasta estar activos.
- Comer fantasma: cadena `GHOST_POINTS = [ 200, 400, 800, 1600 ]` indexada por
  `game.ghostsEaten` (se reinicia a 0 con cada pellet). El fantasma pasa a
  `status: 'eyes'`: no mata ni puede ser comido; camina hacia la puerta
  `( 13, 11 )` al doble de velocidad (`0.2`) siguiendo el campo de distancias
  BFS `EYES_DIST` (precalculado; giro de 180 permitido), baja de forma
  dirigida a
  `( 13, 14 )` y revive saliendo (`status: 'exiting'`) normal: el renacido no
  se re-asusta aunque el modo siga activo (`g.revived`), salvo con un pellet
  nuevo.
- El reloj global scatter/chase queda pausado mientras dura el asustado y se
  reanuda donde iba (`game.tick` sigue avanzando; `modeTicks` no).
- Visual: las pastillas parpadean (radio ~7px); los fantasmas azules
  parpadean a blanco en el último tramo del modo (~2s) como aviso de que se
  acaba; los ojos se dibujan como solo-ojos sin cuerpo.
- Las pastillas cuentan dentro de `dotsRemaining`: hay que comérselas para
  ganar.
- Al perder una vida, el asustado se corta: `frightTicks = 0`, cadena a 0 y
  los fantasmas (incluidos ojos) vuelven al reinicio actual de la SPEC 02.

**Out of scope (para specs futuras):**

- Cartel flotante de puntos ("200") al comer un fantasma: solo marca el
  marcador.
- Duración decreciente por nivel y niveles múltiples: el juego tiene un solo
  nivel.
- Frutas, efecto Elroy, delta-time para pantallas de 120Hz.

## Modelo de datos

```js
// maze.js — parseTile añade
if ( ch === 'o' ) return 4; // power pellet

// MAZE_STR — filas 3 y 23 cambian sus '.' de las esquinas por 'o':
//   fila 3:  '#o####.#####.##.#####.####o#'
//   fila 23: '#o..##................##..o#'

// game.js — constantes nuevas
const FRIGHTENED_TICKS = 360;  // ~6s a ~60fps
const FRIGHTENED_SPEED = 0.05; // mitad de GHOST_SPEED
const EYES_SPEED = 0.2;        // doble de GHOST_SPEED
const GHOST_POINTS = [ 200, 400, 800, 1600 ];

// Estado nuevo en game (createGame y resetPositions lo ponen a cero)
//   game.frightTicks: 0 = sin asustado; > 0 = ticks restantes
//   game.ghostsEaten: índice de cadena 0..3, reiniciado al comer pellet

// Estado por fantasma: g.status añade 'eyes'; g.revived marca al comido con
// el pellet en curso (renace normal, no se re-asusta)
//   g.status: 'pen' | 'exiting' | 'active' | 'eyes'
//   g.revived: true al ser comido; a false al comer pellet salvo 'eyes'

// Campo de distancias BFS a la puerta ( 13, 11 ), precalculado una vez
// desde MAZE al cargar (paredes estaticas); los ojos minimizan
//   EYES_DIST[ y ][ x ]
```

Convenciones heredadas: celdas `( x, y )` con origen arriba-izquierda;
velocidades en celdas/frame; ticks de frame a ~60fps.

## Plan de implementación

1. **Pastillas en el laberinto (`maze.js`, `game.js`, `render.js`).** Tile
   `'o'` → 4 en `parseTile`; cambio de los 4 `.` por `o` en las filas 3 y 23;
   `createGame` cuenta los 4 en `dotsRemaining`; `movePacman` come el valor 4
   (+50 pts, `dotsRemaining--`); `drawDots` distingue: valor 2 = dot pequeño,
   valor 4 = pellet de radio ~7px parpadeando (alterna visible/no cada
   ~10 frames).
   Prueba manual: 4 pastillas grandes parpadean en las esquinas; comer una
   suma 50 y el marcador avanza; aún sin fantasmas azules.
2. **Modo asustado (`game.js`, `render.js`).** `frightTicks`/`ghostsEaten` en
   `createGame` y `resetPositions`; comer el valor 4 activa
   `frightTicks = 360`, reinicia la cadena y da media vuelta a los activos;
   `moveGhost`: activo con `frightTicks > 0` usa `FRIGHTENED_SPEED` y elige
   dirección pseudoaleatoria entre las válidas (sin 180); `updateMode`
   avanza `game.tick` pero congela `modeTicks` mientras `frightTicks > 0`;
   `update` descuenta `frightTicks` cada frame; `drawGhost` pinta azul
   (`#2121de`) a cualquier fantasma mientras `frightTicks > 0`.
   Prueba manual: comer pellet y ver a todos azules, lentos, dando media
   vuelta y moviéndose erráticos; el ciclo scatter/chase no avanza durante
   esos ~6s y luego retoman donde iban.
3. **Comer fantasmas y ojos (`game.js`, `render.js`).** La colisión se ramifica:
   activo asustado → suma `GHOST_POINTS[ ghostsEaten++ ]` y
   `status = 'eyes'`; `eyes` → se ignora; cualquier otro → vida perdida como
   hoy. `moveGhost`: en `'eyes'` avanza a `EYES_SPEED` hacia `( 13, 11 )`
   siguiendo el campo BFS `EYES_DIST` (giro de 180 permitido: converge por
   camino mas corto); al llegar,
   baja dirigido (sin consultar `canMove`, como `exiting`) hasta `( 13, 14 )`
   y pasa a `'exiting'` — revive y sale, porque `exitTick` ya pasó. Dibujo de
   ojos: cuerpo sin pintar, solo los dos ojos.
   Prueba manual: cazar un fantasma (200), verlo volver como ojos rápido,
   entrar a la pocilga y salir renacido; con dos pellets seguidos la cadena
   reinicia en 200.
4. **Parpadeo final (`render.js`).** Cuando `frightTicks` esté en el último
   tramo (≤ 120 ticks), el cuerpo de los fantasmas asustados alterna azul /
   blanco cada ~15 ticks; agotado el tiempo, recuperan color y velocidad.
   Prueba manual: el aviso blanco aparece ~2s antes de que el modo termine.

## Criterios de aceptación

- [ ] Al arrancar hay 4 pastillas grandes parpadeando en `( 1, 3 )`,
      `( 26, 3 )`, `( 1, 23 )`, `( 26, 23 )`.
- [ ] Comer una pastilla suma exactamente 50 pts.
- [ ] Tras comerla, los fantasmas activos dan media vuelta, se pintan azules,
      van a mitad de velocidad y giran de forma errática.
- [ ] Los fantasmas dentro de la pocilga también se pintan azules y no pueden
      ser comidos hasta estar activos.
- [ ] Comer fantasmas asustados suma 200, 400, 800 y 1600 con el mismo pellet;
      la cadena se reinicia a 200 con cada pellet nuevo.
- [ ] El fantasma comido se convierte en ojos que no matan ni mueren, regresan
      a la puerta `( 13, 11 )`, bajan a la pocilga y vuelven a salir activos.
- [ ] El fantasma renacido vuelve normal (color propio, velocidad normal y
      letal) aunque quede modo asustado; un pellet nuevo lo vuelve a asustar.
- [ ] El modo asustado dura ~6s; ~2s antes del final los fantasmas parpadean
      a blanco y después recuperan color y velocidad.
- [ ] Comer un segundo pellet durante el asustado reinicia el temporizador a
      ~6s y la cadena a 200.
- [ ] El ciclo scatter/chase queda congelado durante el asustado y se reanuda
      donde iba (los ticks de salida de la pocilga siguen corriendo).
- [ ] No se puede ganar sin comer las 4 pastillas.
- [ ] Tras perder una vida no queda ningún fantasma azul ni ojos: el reinicio
      es exactamente el de la SPEC 02 (escalonado 1/2/4s).
- [ ] Una partida completa (ganar, perder, reiniciar, con y sin pastillas) no
      lanza errores en la consola.

## Decisiones

- **Sí:** posiciones clásicas `( 1, 3 )`…`( 26, 23 )`. El arcade las pone ahí
  y caen sobre pasillos transitables; las esquinas literales del tablero son
  muro.
- **Sí:** modo asustado completo (comestibles + ojos). Es el paquete que
  SPEC 01/02 aplazaron; sin comestibles, el pellet no cambia la partida.
- **Sí:** duración fija 360 ticks (~6s). Juego de un solo nivel; la escala por
  nivel iría con los niveles.
- **Sí:** cadena 200/400/800/1600 reiniciada por pellet, como el arcade.
- **Sí:** movimiento asustado lento (0.05) y pseudoaleatorio. Facilita la
  caza, como el arcade; huir con greedy los haría casi inalcanzables.
- **Sí:** pausar el reloj scatter/chase durante el asustado (`game.tick`
  sigue, `modeTicks` no). Evita cambios de modo confusos en mitad de la caza;
  los ticks de salida de la pocilga dependen de `game.tick` y siguen
  corriendo, como en el arcade.
- **Sí:** los de la pocilga también se pintan azules pero no son comestibles
  hasta estar activos. Coste casi nulo (el estado es global) y coincide con el
  arcade.
- **No:** cartel flotante de puntos. Más estado y render por poca
  información; el marcador ya lo refleja.
- **Sí:** las pastillas cuentan para ganar (arcade: 244 piezas). Sin ello
  quedarían piezas opcionales.
- **Sí:** ojos a doble velocidad (0.2) por las calles normales; solo el tramo
  puerta → pocilga es dirigido, igual que la salida (`exiting`).
- **Sí:** revivir como `'exiting'`. `exitTick` ya pasó, así que "renacer y
  salir enseguida" sale gratis con la maquinaria de la SPEC 01.
- **No:** ojos que atraviesan muros. Usan el laberinto; solo la puerta se
  cruza de forma dirigida.
- **Sí:** el renacido vuelve normal (color propio, velocidad normal y letal)
  aunque quede tiempo asustado. Decisión tomada al implementar el paso 3: la
  spec no lo cubría y el literal re-comestible desbordaba la cadena a NaN. Un
  pellet nuevo lo re-asusta, salvo que aún esté como ojos de regreso.
- **Sí:** campo de distancias BFS (`EYES_DIST`) para el regreso de los ojos,
  en vez del greedy con objetivo fijo previsto. Decisión tomada al implementar
  el paso 3: el greedy sin 180° entraba en ciclos infinitos cerca de la puerta
  (traza con periodo ~250 frames) y hacía giras de varios segundos. BFS
  garantiza el camino más corto y el regreso ágil del arcade.

## Riesgos

| Riesgo | Mitigación |
| ------ | ---------- |
| Pantallas de 120Hz acortan el asustado a ~3s (limitación preexistente) | Aceptada y registrada desde SPEC 01; el delta-time toca todo el movimiento y va en otra spec. |
| El asustado interacciona con 4 estados de fantasma (`pen`/`exiting`/`active`/`eyes`) | Estados excluyentes: el asustado solo altera el comportamiento de `active`; los ojos nunca se asustan; `resetPositions` ya normaliza todo al perder vida. |

## Lo que **no** entra en esta spec

- Cartel flotante de puntos.
- Duración decreciente por nivel, niveles múltiples y frutas.
- Delta-time para pantallas de 120Hz.
- Efecto Elroy.

Cada una de ellas, si llega, va en su propia spec.
