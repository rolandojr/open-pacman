# SPEC 04 — Fantasmas solo por los caminos delimitados del mapa

> **Estado:** Implementado  
> **Depende de:** SPEC 01, SPEC 03  
> **Fecha:** 2026-12-08  
> **Objetivo:** Corregir la desincronización que, al terminar el modo asustado,
> hace que los fantasmas atraviesen paredes, garantizando que solo circulen por
> los caminos delimitados del mapa.

## Por qué existe esta spec

Se reportó que "los fantasmas caminan sobre las paredes". Una simulación de la
lógica (misma metodología de verificación que usó la SPEC 02 para su reporte)
confirmó que esta vez sí hay bug real, y encontró la causa exacta:

- `moveGhost` solo decide en celdas alineadas (`aligned()`); entre centros
  avanza a ciegas en `g.dir` confiando en que la última decisión fue válida.
- Durante el susto, los activos no renacidos van a `FRIGHTENED_SPEED = 0.05`,
  así que su fase (fracción de celda) pasa a ser múltiplo de `0.05`.
- Si el susto termina con un fantasma a mitad de celda en fase impar de `0.05`
  (p. ej. `y = 8.55`), al retomar `0.1` esa fase ya nunca cae en un entero
  (`0.55 + 0.1·k` módulo 1 recorre `{0.05 … 0.95}` sin tocar `0`).
- `aligned()` no vuelve a cumplirse: `decideGhost` y `canMove` dejan de
  consultarse y el fantasma sigue recto atravesando muros y bordes; la siguiente
  media vuelta lo manda igual de recto en sentido opuesto.

Las medias vueltas del ciclo scatter/chase y de las pastillas **no**
desincronizan: actúan sobre fases múltiplo de `0.1`, que re-alinean con paso
`0.1`. El disparador único es el fin del susto con fase impar. Los ojos y la
salida de la pocilga ya se auto-protegen (`moveEyes` topa su paso en el centro
de celda, game.js:316-323; `moveExitingGhost` hace snap a `( 13, 11 )`). Por eso
el bug apareció con la SPEC 03 y no antes.

Evidencia de la simulación: el código actual acumuló 20 episodios de fantasma
dentro de una celda-pared en 150k frames, todos con fase impar de `0.05` y
todos con el susto ya terminado (ninguno durante el susto activo). Con el
arreglo propuesto (el mismo tope de `moveEyes` aplicado a `moveGhost`) la
simulación cubrió 400k frames y 196 partidas sin un solo episodio, aunque el
disparador ocurrió 780 veces: cada desincronización se cura sola al cruzar el
centro de la siguiente celda.

## Alcance

**In:**

- Sustituir el avance final de `moveGhost` (game.js:364-365) por el paso con
  tope: el movimiento nunca salta el centro de la siguiente celda del eje de
  avance (patrón idéntico al de `moveEyes`).
- Comportamiento resultante: cualquier fantasma activo (normal, asustado o
  renacido) aterriza exactamente en cada centro de celda, decide ahí y por
  tanto jamás pisa muro ni puerta ni sale del tablero, se cure del desfase que
  se cure.
- Todo lo demás queda igual: velocidades (0.1/0.05/0.2), medias vueltas, ciclo
  scatter/chase, túnel (`wrapTunnel` se aplica tras el paso), salida de
  pocilga, regreso de ojos, colisiones y puntuación. El guard
  `!canMove → return` se conserva como doble seguro.

**Out of scope (para specs futuras):**

- Cambios en `render.js`: el dibujado de muros, puerta y sprites no cambia.
- Aplicar el tope a Pac-Man: no padece el bug (nunca se invierte a mitad de
  celda y su `0.125` re-alinea cada 8 frames).
- Delta-time para pantallas de 120Hz (limitación preexistente, SPEC 01).
- Rediseño del modo asustado o de la salida de la pocilga (SPEC 03/02 tal cual).

## Modelo de datos

Esta spec **no introduce datos nuevos**: reutiliza el modelo de las SPEC 01/03
(`g.status`, `g.dir`, velocidades existentes). El cambio es únicamente el modo
de calcular el paso final de `moveGhost`:

```js
// game.js — paso final de moveGhost (antes: g.x += d.x * speed; g.y += d.y * speed)
if ( d.x !== 0 ) {
  const next = g.x + d.x * speed;
  g.x = d.x > 0 ? Math.min( next, Math.floor( g.x ) + 1 )
                : Math.max( next, Math.ceil( g.x ) - 1 );
} else {
  const next = g.y + d.y * speed;
  g.y = d.y > 0 ? Math.min( next, Math.floor( g.y ) + 1 )
                : Math.max( next, Math.ceil( g.y ) - 1 );
}
wrapTunnel( g, width );
```

El tope (`floor + 1` / `ceil - 1`) hace que el paso aterrice exactamente en el
centro de la celda siguiente, cualquiera que sea la fase de partida, y
`aligned()` se cumple ahí. Convenciones heredadas: celdas `( x, y )` con origen
arriba-izquierda; velocidades en celdas/frame.

## Plan de implementación

1. **Paso con tope en `moveGhost` (`src/js/game.js`, líneas 364-365).**
   Sustituir los dos `+=` del avance final por las ramas con
   `Math.min`/`Math.max` del modelo de datos, dejando `wrapTunnel` a
   continuación y el guard `!canMove → return` intacto. No se toca nada más.
   Prueba manual: abrir `src/index.html` y jugar; el movimiento se ve idéntico
   (velocidades, giros, túnel, salida 1/2/4s, ojos). Prueba dirigida al bug:
   comer una pastilla con fantasmas a la vista y mirar el instante en que
   dejan de ser azules (~6 s): todos siguen por los pasillos y giran en los
   cruces; ninguno se mete en un muro ni se pierde del tablero. Repetir con
   varias pastillas y encadenando dos seguidas; cazar un fantasma y verificar
   que sus ojos regresan y renace con normalidad.

## Criterios de aceptación

- [ ] En una partida de verificación con varias pastillas comidas, ningún
      fantasma atraviesa nunca una pared ni sale del tablero: giran en cada
      intersección y quedan siempre sobre pasillos.
- [ ] En el instante en que termina el modo asustado (dejan de ser azules) con
      fantasmas a mitad de pasillo, todos siguen circulando por caminos en vez
      de seguir recto a través de muros.
- [ ] Ningún fantasma activo pisa la puerta rosa: solo la cruzan `exiting` y
      `eyes` de forma dirigida, como hasta ahora.
- [ ] Las velocidades no cambian: asustados a mitad, ojos al doble, activos a
      plena (SPEC 03 intacta).
- [ ] Cazar un fantasma asustado sigue funcionando: ojos → puerta → pocilga →
      renace y sale.
- [ ] El túnel de la fila 14 sigue funcionando igual para los fantasmas.
- [ ] Tras perder una vida, la salida escalonada 1/2/4s de la SPEC 02 se
      repite igual.
- [ ] Una partida completa (ganar, perder, reiniciar, con y sin pastillas) no
      lanza errores en la consola.
- [ ] (Opcional) La simulación de lógica en `node` usada para diseñar esta
      spec, re-ejecutada sobre el código corregido, reporta 0 episodios de
      fantasma en celda-pared tras ~400k frames con pastillas forzadas.

## Decisiones

- **Sí:** tope al centro de celda en `moveGhost`, replicando `moveEyes`. Cura
  cualquier desfase en el cruce del centro siguiente, sin saltos visibles ni
  estado nuevo. Verificado en simulación: 0 episodios en 400k frames frente a
  20 en 150k del código actual, con el disparador ocurriendo 780 veces.
- **No:** snap de posición al invertir o al acabar el susto. Saltos visuales
  de hasta ~9 px (0.45 celdas) y que habría que cubrir caso a caso.
- **No:** encolar inversiones y cambios de velocidad hasta alinear. Estado
  extra por fantasma y hasta 10 frames de retardo en lo que se ve.
- **Sí:** solo fantasmas; Pac-Man queda fuera. No padece el bug y el cambio
  se queda contenido en `moveGhost`.
- **Sí:** medias vueltas, susto, ojos y salida de pocilga tal cual. El bug no
  está en esas reglas sino en el paso que permite saltarse centros.
- **Sí:** conservar el guard `!canMove → return` como doble seguro; con el
  tope queda casi inerte pero no cuesta nada.
- **Sí:** la puerta sigue siendo tránsito dirigido de `exiting`/`eyes`
  (decisión heredada de SPEC 01/03): es parte de los caminos delimitados.
- **No:** tocar `render.js`. El reporte es de movimiento; el dibujado de muros
  y pasillos no cambia.

## Riesgos

| Riesgo | Mitigación |
| ------ | ---------- |
| El tope recorta el frame que cruza un centro (p. ej. 8.95 + 0.1 → 9.0 en vez de 9.05) | Solo afecta a ese frame y como máximo 0.05 celdas (1 px): imperceptible; es el mismo tope que los ojos ya aplican desde SPEC 03. |
| Regresión en ojos, salida de pocilga o Pac-Man | El cambio toca únicamente el avance final de `moveGhost`; `moveEyes`, `moveExitingGhost`, `movePenGhost` y `movePacman` no se modifican. |
| Una spec futura introduce otra fuente de desfase (teletransportes, empujones…) | El tope es estructural: cualquier fantasma activo re-alinea en el centro siguiente, se cure de la fase que sea. El invariante queda blindado, no solo este bug. |

## Lo que **no** entra en esta spec

- Cambios de render (muros, puerta, sprites).
- Tope en el movimiento de Pac-Man.
- Delta-time para pantallas de 120Hz.
- Rediseño del modo asustado o de la salida de la pocilga.

Cada una de ellas, si llega, va en su propia spec.
