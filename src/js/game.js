// game.js
// Estado y reglas. Depende de globals de maze.js: MAZE, TUNNEL_ROW,
// PACMAN_START, GHOST_STARTS, SCATTER_CORNERS.

const DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };
// Prioridad de desempate clasica al elegir direccion: up > left > down > right.
const DIR_PRIORITY = [ 'up', 'left', 'down', 'right' ];

const PACMAN_SPEED = 0.125; // 1/8 celda/frame -> alinea cada 8 frames
const GHOST_SPEED = 0.1;    // 1/10 celda/frame

// Ritmo scatter/chase en ticks de frame (~60fps como el resto del juego).
const SCATTER_TICKS = 420; // ~7s
const CHASE_TICKS = 1200;  // ~20s
const MODE_CYCLES = 4;     // despues: chase permanente

// Salida escalonada de la pocilga, en ticks (blinky nace fuera).
const PEN_EXIT_TICKS = { pinky: 60, inky: 120, clyde: 240 };

// Crea una partida nueva. Copia MAZE (pristino) a game.grid para poder comer
// dots sin destruir el original, y reiniciar.
function createGame() {
  const grid = MAZE.map( ( row ) => row.slice() );
  // La celda de inicio de Pacman arranca sin dot.
  grid[ PACMAN_START.y ][ PACMAN_START.x ] = 0;

  let dots = 0;
  for ( const row of grid ) for ( const v of row ) if ( v === 2 ) dots++;

  return {
    state: 'start',
    score: 0,
    lives: 3,
    dotsRemaining: dots,
    grid,
    tick: 0,
    mode: 'scatter',
    modeTicks: 0,
    cycleIndex: 0,
    pacman: {
      x: PACMAN_START.x,
      y: PACMAN_START.y,
      dir: 'left',
      nextDir: null,
      speed: PACMAN_SPEED,
    },
    ghosts: GHOST_STARTS.map( ( g ) => ( {
      x: g.x,
      y: g.y,
      dir: 'up',
      speed: GHOST_SPEED,
      kind: g.kind,
      // blinky nace fuera; el resto espera en la pocilga su tick de salida.
      status: g.kind === 'blinky' ? 'active' : 'pen',
      exitTick: PEN_EXIT_TICKS[ g.kind ] || 0,
    } ) ),
  };
}

function aligned( v ) {
  return Math.abs( v - Math.round( v ) ) < 1e-3;
}

// Una celda es muro? Pared (1) y puerta (3) bloquean a todos; la puerta
// solo se cruza durante la salida dirigida, que no consulta canMove.
function isWall( grid, x, y ) {
  if ( y < 0 || y >= grid.length ) return true;
  if ( x < 0 || x >= grid[ 0 ].length ) return true;
  const v = grid[ y ][ x ];
  return v === 1 || v === 3;
}

// Se puede avanzar desde (x,y) en la direccion dir?
function canMove( grid, x, y, dir ) {
  const d = DIRS[ dir ];
  if ( !d ) return false;
  const tx = x + d.x;
  const ty = y + d.y;
  // Tunel: salir por un borde en la fila del tunel siempre es valido.
  if ( ty === TUNNEL_ROW && ( tx < 0 || tx >= grid[ 0 ].length ) ) return true;
  return !isWall( grid, tx, ty );
}

function wrapTunnel( a, width ) {
  if ( Math.round( a.y ) === TUNNEL_ROW ) {
    if ( a.x < 0 ) a.x += width;
    else if ( a.x >= width ) a.x -= width;
  }
}

function movePacman( game ) {
  const p = game.pacman;
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( p.x ) && aligned( p.y ) ) {
    p.x = Math.round( p.x );
    p.y = Math.round( p.y );

    // Aplicar giro pendiente si es posible.
    if ( p.nextDir && canMove( grid, p.x, p.y, p.nextDir ) ) {
      p.dir = p.nextDir;
      p.nextDir = null;
    }
    // Comer dot.
    if ( grid[ p.y ][ p.x ] === 2 ) {
      grid[ p.y ][ p.x ] = 0;
      game.score += 10;
      game.dotsRemaining--;
    }
    // Si no puede seguir, se detiene en la celda.
    if ( !canMove( grid, p.x, p.y, p.dir ) ) return;
  }

  const d = DIRS[ p.dir ];
  p.x += d.x * p.speed;
  p.y += d.y * p.speed;
  wrapTunnel( p, width );
}

// Objetivo de chase por kind (celdas; puede quedar fuera del tablero).
function chaseTarget( game, g ) {
  const p = game.pacman;
  const px = Math.round( p.x );
  const py = Math.round( p.y );
  const pd = DIRS[ p.dir ];

  if ( g.kind === 'blinky' ) return { x: px, y: py };
  if ( g.kind === 'pinky' ) return { x: px + 4 * pd.x, y: py + 4 * pd.y };
  if ( g.kind === 'inky' ) {
    // Flanqueo: punto 2 delante de pacman "doblado" respecto a blinky
    // (buscado por kind, nunca por indice).
    const blinky = game.ghosts.find( ( o ) => o.kind === 'blinky' );
    const bx = Math.round( blinky.x );
    const by = Math.round( blinky.y );
    return { x: 2 * ( px + 2 * pd.x ) - bx, y: 2 * ( py + 2 * pd.y ) - by };
  }
  // clyde: persigue lejos; a 8 celdas o menos se retira a su esquina.
  const dist = Math.abs( g.x - px ) + Math.abs( g.y - py );
  if ( dist > 8 ) return { x: px, y: py };
  return SCATTER_CORNERS.clyde;
}

function decideGhost( game, g ) {
  const grid = game.grid;
  // En scatter cada fantasma apunta a su esquina; en chase, a su presa.
  const target =
    game.mode === 'scatter' ? SCATTER_CORNERS[ g.kind ] : chaseTarget( game, g );

  // Candidatos validos sin giro de 180; el orden marca la prioridad de
  // desempate (up > left > down > right).
  const options = DIR_PRIORITY.filter(
    ( dir ) => dir !== OPPOSITE[ g.dir ] && canMove( grid, g.x, g.y, dir )
  );
  // Sin salida (callejon): permitir el giro de 180.
  const choices = options.length ? options : [ OPPOSITE[ g.dir ] ];

  let best = choices[ 0 ];
  let bestDist = Infinity;
  for ( const dir of choices ) {
    const d = DIRS[ dir ];
    const nx = g.x + d.x;
    const ny = g.y + d.y;
    const dist = Math.abs( nx - target.x ) + Math.abs( ny - target.y );
    if ( dist < bestDist ) {
      bestDist = dist;
      best = dir;
    }
  }
  g.dir = best;
}

// Espera en la pocilga: oscilacion vertical entre las filas 13 y 15.
function movePenGhost( g ) {
  if ( g.dir === 'up' && g.y <= 13 + 1e-3 ) g.dir = 'down';
  else if ( g.dir === 'down' && g.y >= 15 - 1e-3 ) g.dir = 'up';
  const d = DIRS[ g.dir ];
  g.y += d.y * g.speed;
}

// Salida dirigida: alinea su x a 13, sube atravesando la puerta (sin
// consultar canMove) hasta ( 13, 11 ) y pasa a 'active'.
function moveExitingGhost( g ) {
  if ( Math.abs( g.x - 13 ) > 1e-3 ) {
    const dx = g.x < 13 ? g.speed : -g.speed;
    g.x = Math.abs( dx ) > Math.abs( 13 - g.x ) ? 13 : g.x + dx;
    return;
  }
  g.x = 13;
  g.y -= g.speed;
  if ( g.y <= 11 + 1e-3 ) {
    g.y = 11;
    g.status = 'active';
  }
}

function moveGhost( game, g ) {
  // Pocilga: espera oscilando hasta su tick de salida.
  if ( g.status === 'pen' ) {
    if ( game.tick >= g.exitTick ) g.status = 'exiting';
    else {
      movePenGhost( g );
      return;
    }
  }
  // Salida dirigida hacia fuera de la pocilga.
  if ( g.status === 'exiting' ) {
    moveExitingGhost( g );
    return;
  }

  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( g.x ) && aligned( g.y ) ) {
    g.x = Math.round( g.x );
    g.y = Math.round( g.y );
    decideGhost( game, g );
    if ( !canMove( grid, g.x, g.y, g.dir ) ) return;
  }

  const d = DIRS[ g.dir ];
  g.x += d.x * g.speed;
  g.y += d.y * g.speed;
  wrapTunnel( g, width );
}

function resetPositions( game ) {
  const p = game.pacman;
  p.x = PACMAN_START.x;
  p.y = PACMAN_START.y;
  p.dir = 'left';
  p.nextDir = null;

  // El escalonado de la pocilga y el ciclo de modos se reinician.
  game.tick = 0;
  game.mode = 'scatter';
  game.modeTicks = 0;
  game.cycleIndex = 0;

  game.ghosts.forEach( ( g, i ) => {
    const start = GHOST_STARTS[ i ];
    g.x = start.x;
    g.y = start.y;
    g.dir = 'up';
    // blinky vuelve a nacer fuera; el resto, a esperar en la pocilga.
    g.status = start.kind === 'blinky' ? 'active' : 'pen';
    g.exitTick = PEN_EXIT_TICKS[ start.kind ] || 0;
  } );
}

function collides( a, b ) {
  return Math.abs( a.x - b.x ) < 0.5 && Math.abs( a.y - b.y ) < 0.5;
}

// Ritmo global: alterna scatter 420 ticks / chase 1200 ticks durante
// MODE_CYCLES ciclos completos; despues queda chase permanente.
function updateMode( game ) {
  game.tick++;
  game.modeTicks++;
  if ( game.cycleIndex >= MODE_CYCLES ) return; // chase permanente ya
  const limit = game.mode === 'scatter' ? SCATTER_TICKS : CHASE_TICKS;
  if ( game.modeTicks < limit ) return;

  game.mode = game.mode === 'scatter' ? 'chase' : 'scatter';
  game.modeTicks = 0;
  if ( game.mode === 'chase' ) game.cycleIndex++;
  // Al cambiar de modo, los fantasmas activos dan media vuelta.
  game.ghosts.forEach( ( g ) => {
    if ( g.status === 'active' ) g.dir = OPPOSITE[ g.dir ];
  } );
}

function update( game ) {
  updateMode( game );
  movePacman( game );
  game.ghosts.forEach( ( g ) => moveGhost( game, g ) );

  for ( const g of game.ghosts ) {
    if ( collides( game.pacman, g ) ) {
      game.lives--;
      if ( game.lives <= 0 ) {
        game.state = 'lost';
        return;
      }
      resetPositions( game );
      break;
    }
  }

  if ( game.dotsRemaining <= 0 ) game.state = 'won';
}

window.createGame = createGame;
window.update = update;
window.DIRS = DIRS;
