# SPEC 02 — Salida escalonada de la pocilga a 1/2/4 segundos

> **Estado:** Implementado  
> **Depende de:** SPEC 01  
> **Fecha:** 2026-12-08  
> **Objetivo:** Ajustar los tiempos de salida escalonada de la pocilga de
> 0/3/6s (pinky/inky/clyde) a 1/2/4s para que salgan una tras otra más pronto.

## Por qué existe esta spec

Se reportó que los fantasmas "quedaban atrapados" en la pocilga. La verificación del
código actual (commit 5aefb53, paso 4 de la SPEC 01) con una simulación de la lógica
confirmó que la salida escalonada **ya funciona**: el reporte correspondía a la espera de
0/3/6s. Lo que queda por hacer es afinar esos tiempos según decisión del jugador.

## Alcance

**In:**

- Nuevos tiempos de salida por fantasma, medidos desde que arranca la partida (o desde
  el reinicio tras perder una vida): pinky ~1s, inky ~2s, clyde ~4s.
- Se mantiene sin cambios el resto del mecanismo de la SPEC 01: oscilación vertical
  dentro de la pocilga mientras esperan, salida dirigida (alinea x a 13, sube hasta
  `( 13, 11 )`), blinky naciendo fuera, reinicio del escalonado al perder vida.

**Out of scope (para specs futuras):**

- Modo asustado, power pellets y ojos de regreso a la pocilga (confirmado; la SPEC 01
  ya lo aplazaba).
- Salida por dots comidos (variante arcade estricta): se consideró y se descartó.
- Delta-time: en pantallas de 120Hz los tiempos se reducen a la mitad (limitación
  preexistente, registrada en la SPEC 01).

## Modelo de datos

```js
// game.js — único cambio de datos
const PEN_EXIT_TICKS = { pinky: 60, inky: 120, clyde: 240 };
// antes: { pinky: 0, inky: 180, clyde: 360 }
```

El resto del modelo (`g.status`, `g.exitTick`, `game.tick`) se reutiliza tal cual de la
SPEC 01. Convención: ticks de frame a ~60fps → 60 ticks ≈ 1s.

## Plan de implementación

1. Cambiar `PEN_EXIT_TICKS` en `src/js/game.js` (línea 24) a
   `{ pinky: 60, inky: 120, clyde: 240 }`. Prueba manual: recargar `src/index.html`;
   pinky sale ~1s, inky ~2s, clyde ~4s; perder una vida a propósito y comprobar que el
   escalonado se repite igual.

## Criterios de aceptación

- [ ] Al pulsar Start, pinky sale de la pocilga ~1s después, no de inmediato.
- [ ] Inky sale ~2s después de arrancar la partida.
- [ ] Clyde sale ~4s después de arrancar la partida.
- [ ] Mientras esperan, los tres siguen oscilando arriba/abajo dentro de la pocilga.
- [ ] Tras perder una vida, el escalonado se reinicia con los mismos tiempos 1/2/4s.
- [ ] Blinky sigue naciendo fuera de la pocilga en `( 13, 11 )`.
- [ ] Ningún fantasma activo re-entra a la pocilga por la puerta.
- [ ] Una partida completa (ganar, perder, reiniciar) no lanza errores en la consola.

## Decisiones

- **Sí:** tiempos absolutos por fantasma (pinky 1s, inky 2s, clyde 4s) desde el
  arranque, sustituyendo 0/3/6s. Elección directa del usuario.
- **No:** interpretar 1/2/4 como intervalos entre salidas (daría 1/3/7s). El
  paralelismo con los 0/3/6 que sustituye indica tiempos absolutos.
- **No:** salida por dots comidos (arcade estricto). Se prefieren tiempos fijos.
- **No:** "arreglar" un atrapamiento inexistente. La simulación confirmó que la salida
  ya funciona; no hay bug que corregir.
- **Sí:** mantener oscilación, salida dirigida y reinicio tras perder vida: cambio de
  una sola constante, sin tocar estructura.
- **Sí:** ticks de frame a ~60fps, coherente con todo el juego (limitación 120Hz
  heredada y aceptada).

## Lo que **no** entra en esta spec

- Modo asustado, power pellets y ojos de regreso a la pocilga.
- Salida por dots comidos.
- Delta-time para pantallas de 120Hz.
- Rediseño del mecanismo de salida (oscilación y salida dirigida se mantienen).

Cada una de ellas, si llega, va en su propia spec.
