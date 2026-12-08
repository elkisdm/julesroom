# Getting started

From a clean clone to a working room on your machine. Versión en español: [guia-de-inicio.md](guia-de-inicio.md).

## Requirements

- Node 22 (the version it is tested with).
- pnpm 10. The repo pins `pnpm@10.0.0` in `packageManager`.
- Optional: `livekit-server` on your PATH. It is the voice and positions server (guests and proximity voice); `pnpm dev:sala` starts it only if it finds it. Without it the room starts in single-player mode: no voice or guests, but pets, your own character, generated objects and agents all work. Install it following the LiveKit documentation.
- A modern browser with WebGL. A microphone if you want to test voice.

## Steps

1. Clone the repository and enter the folder.
2. Install dependencies:

   ```sh
   pnpm install
   ```

3. Start the full room from the repo root:

   ```sh
   pnpm dev:sala
   ```

4. Open http://localhost:5352/crear.html (add `?mascota=husky` at the end and your pet comes along from onboarding to the room).

`pnpm dev:sala` starts the web app and the local server (tokens, agents and generated objects) and, if `livekit-server` is installed, LiveKit. Ports, all on loopback only: web 5352, tokens 8797, agents 8798, generated objects 8799 and, with LiveKit, 7880 (signaling), 7881 (TCP) and 7882 (UDP). If `livekit-server` is not installed it prints one line ("livekit-server no está instalado: la sala arranca individual, sin voz ni invitados") and does not reserve ports 7880–7882. To try that mode even if you have it installed: `SALA_SIN_LIVEKIT=1 pnpm dev:sala`. If one is taken, the script fails without touching the process that holds it. Ctrl+C stops what it started.

## Create your room and join from a second browser

1. In `crear.html` pick a world, a name, a character and agents. Continue to the "Invitar" (invite) step.
2. Copy the invitation link and join first. The room owner must stay connected, because they share their world and furniture.
3. Open the link in another browser or profile. The guest picks a name and clothes, and receives the owner's world and furniture.
4. Bring both characters close and press "Usar mi voz" (use my voice). The explanation appears before the browser asks for microphone permission. If you walk more than 5.625 meters away, you stop hearing the other person.

To talk to an agent, walk up and press E, or type `@Name hello` using an agent name from your world.

## AI model: simulated or your own key

Without a key, agents use a simulated provider and the interface says so. You need nothing else to try it.

To use Claude with your own key, copy `.env.example` to `.env` in the repo root (git ignores it) and fill in `ANTHROPIC_API_KEY`. The server also reads `~/.config/oficina-agentes/.env`, and if a variable is in both files the one in `~/.config` wins. Only the local server reads it, in memory: it does not copy or log it and it never reaches the browser. Restart `pnpm dev:sala` after creating it. With a key, the conversation with agents (E or `@Name`) is answered by Claude, also when the room started in single-player mode, without LiveKit.

To force the simulated provider even if you have a key:

```sh
SALA_SIMULADA=1 pnpm dev:sala
```

## Pets, visitors and your own character

- **Pet**: open `http://localhost:5352/crear.html?mascota=husky` (also `bug`, `pato` or `robot`). The parameter is kept through the whole onboarding; once in the room it follows you, copies your jumps, lies down beside you when you sit, and you can pet it with E. The models live in `apps/lab/public/modelos-generados/`.
- **Fixed visitors and characters**: `?visitante=<id>` and `?personaje=<id>` read the catalogs in `apps/lab/src/creacion/visitantes.ts` and `personajes.ts`, which ship empty: add an entry there and drop its GLB in the same folder.
- **Your own character from an image**: in the "You" step of onboarding, the "Desde imagen" tab turns a photo or a drawing into a character with the same movement as the block avatar. It needs a Tripo key (below); about 140 credits per character, 5 of them for the preview sketch, which you can repeat.
- **"Ask for it and it appears"**: in build mode (key B), type the piece of furniture you want and it shows up in your hand (about 35 credits per object).

These are lab features and local only: guests do not see pets, characters or generated objects.

### Tripo key

Get a Tripo key at [developers.tripo3d.ai](https://developers.tripo3d.ai/?invite=5JT6NBPTXE) (that link is the author's invitation link and gives 10% off). Put it in the repo-root `.env`, on the `TRIPO_API_KEY=` line (from `.env.example`), or in `~/.config/oficina-agentes/.env`, and restart `pnpm dev:sala`. The server reads it in memory; it never reaches the browser. Without a key the generate button warns and the rest of the room works. With `SALA_SIMULADA=1` the whole flow runs in test mode without calling Tripo or spending credits.

Each feature has a daily cap (10 objects, 3 characters, 15 sketches), configurable in `apps/lab/servidor/tripo/config.ts`. So the character comes out in the room's style, the sketch uses a generic style anchor image that ships with the code (`apps/lab/servidor/tripo/ancla-estilo.png`); if you drop your own at `apps/lab/.modelos-tripo/ancla-estilo.png`, that one is used. The generic one has not been tried against the real Tripo service. Details: [apps/lab/servidor/README.md](../apps/lab/servidor/README.md) (in Spanish).

## Tests, typecheck and lint

From the root:

```sh
pnpm test
pnpm typecheck
pnpm lint
```

For a single app or package, for example the engine:

```sh
pnpm -F @oficina/motor test
```

The browser tests for the room need Chrome installed and the room running with `SALA_SIMULADA=1 pnpm dev:sala`. In another terminal:

```sh
node apps/sala/e2e/envivo.mjs --video
node apps/sala/e2e/resiliencia-envivo.mjs
```

## Common problems

- **Port in use.** The script fails with "Puerto N ocupado". Close whatever uses it and try again.
- **`livekit-server` not found.** It is not an error: the room starts in single-player mode and says so. If you want voice and guests, install it and check that the command works in your terminal before running `pnpm dev:sala`.
- **You cannot hear the other character.** Bring them closer. Voice starts at 4.5 m and is cut beyond 5.6 m. Also check the browser's microphone permission.
- **Agents answer with sample text.** No key is configured, or `SALA_SIMULADA=1` is set.
- **No voice services.** `pnpm --filter @oficina/lab dev --port 5352` opens the single-player room, without the shared room.

Technical details on startup, the whiteboard and end-to-end tests are in [apps/lab/servidor/README.md](../apps/lab/servidor/README.md) (Spanish). What does not exist yet (accounts, server-side saving, billing) is listed in the [README](../README.en.md).
