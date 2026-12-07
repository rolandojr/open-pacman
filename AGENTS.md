# AGENTS.md

Vanilla JS/HTML/CSS Pac-Man. No bundler, no `package.json`, no build, lint, typecheck, or test commands — do not invent any. Verification is manual: open `src/index.html` directly in a browser (works over `file://`; no modules, no fetch) or via any static server.

## Architecture (script order matters)

The four JS files are loaded as classic `<script>` tags in `src/index.html` in dependency order and share globals (no ES modules):

1. `src/js/maze.js` — exports globals `MAZE`, `TUNNEL_ROW`, `PACMAN_START`, `GHOST_STARTS`
2. `src/js/game.js` — state/rules; exposes `createGame()` / `update()`
3. `src/js/render.js` — canvas drawing; exposes `draw()`
4. `src/js/main.js` — loop, keyboard, overlays; consumes the above

Adding a JS file requires adding its `<script>` tag to `src/index.html` in the right position. Each file has a header comment stating its role and which globals it depends on — keep that convention.

## Maze data rules

- `MAZE_STR` in `maze.js` is 31 strings of 28 chars, parsed to numbers: `#`=wall(1), `.`=dot(2), ` `=walkable empty(0), `-`=pen door(3). Coordinates are cells with origin top-left, x ∈ [0,27], y ∈ [0,30]; the maze is symmetric between cols 13 and 14.
- `game.js` copies `MAZE` into `game.grid` each game and eats dots there. Never mutate `MAZE` itself; `render.js` draws from `game.grid`, not `MAZE`.

## Conventions

- Comments, UI strings, README, and specs are in **Spanish**. Match the user's language in replies.
- Code style: spaces inside parens (e.g. `( x )`, `foo( a, b )`), ALL_CAPS consts for shared read-only data.

## Workflow: spec-driven development

This repo exists to practice spec-driven development (see `README.md`). For any non-trivial feature:

- Design first with the `spec` skill (`.agents/skills/spec/`): specs are numbered markdown files in `specs/` (e.g. `01-...md`, folder doesn't exist yet), following `.agents/skills/spec/template.md`, written in Spanish to match previous specs.
- Implement with the `spec-impl` skill: branch per spec named `spec-NN-slug`, step commits `spec-NN-step-MM`. Skill versions are pinned in `skills-lock.json`.
