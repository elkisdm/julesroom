# Jules Room

Jules Room is a shared 3D room that runs in the browser. Your team walks around with a character, talks by proximity and chats with AI agents. Everyone builds their own room from worlds (templates), furniture and outfits.

It is built with React Three Fiber and LiveKit. The code is open source under AGPL-3.0.

[Versión en español](README.md)

Note: the code, commit messages and most documents are written in Spanish. Issues and pull requests in English are welcome.

## What you can do today

- Create a room from four worlds: Trading, Office, Mansion and Auditorium.
- Pick a name, a character and an outfit.
- Invite someone with a link: they receive your world and your furniture.
- Talk by proximity: you hear whoever is close and stop hearing them as you walk away.
- Talk to AI agents by walking up to them and pressing E, or by typing `@Name message`.
- Change furniture and styles in build mode, and save the room in your browser.
- Lab feature, local only: ask for an object with a text prompt in build mode and place it like any other piece of furniture. A local server requests it from the Tripo API (you need your own key; without one, test mode returns a sample box). Guests do not see generated objects. The rest of the catalog is still drawn by code; see [apps/lab/servidor/README.md](apps/lab/servidor/README.md) (in Spanish).
- A pet (`?mascota=husky`) that follows you and reacts, and your own character made from a photo or a drawing ("Desde imagen", with your Tripo key). See the [getting started guide](docs/getting-started.md#pets-visitors-and-your-own-character).

## Run it locally

You need Node 22 (the version it is tested with), pnpm 10 (the repo pins `pnpm@10.0.0`) and, if you want voice and guests, `livekit-server` on your PATH (it is optional: without it the room starts in single-player mode and says so; `SALA_SIN_LIVEKIT=1 pnpm dev:sala` forces that mode).

```sh
pnpm install
pnpm dev:sala
```

Open http://localhost:5352/crear.html. A longer walkthrough is in [docs/getting-started.md](docs/getting-started.md).

Without a model key, agents answer through a simulated provider and the interface says so. The Anthropic and Tripo keys go in a `.env` at the repo root (copy `.env.example`; git ignores it) or in `~/.config/oficina-agentes/.env`; only the local server reads them. Get a Tripo key at [developers.tripo3d.ai](https://developers.tripo3d.ai/?invite=5JT6NBPTXE) (it is the author's invitation link and gives 10% off). See the [getting started guide](docs/getting-started.md).

## Repository layout

| Path                 | What it is                                                       |
| -------------------- | ---------------------------------------------------------------- |
| `packages/oficina`   | 3D engine: worlds, furniture, outfits, animation and room editor |
| `packages/presencia` | Positions and proximity voice on top of LiveKit                  |
| `packages/agentes`   | Agent conversation, Claude provider and simulated provider       |
| `apps/lab`           | Web app: room creation, entry flow and engine lab                |
| `apps/sala`          | LiveKit token server and room client                             |
| `apps/agentes-lab`   | Agent server and conversation test room                          |
| `docs/`              | Guides, architecture decisions (`docs/adr/`) and specifications  |

## Project status

Working locally: a room shared between browsers, proximity voice, agents with streamed replies, a furniture and style editor, and outfits.

Not there yet:

- Accounts or sign-in. The person who creates the room must stay connected to share their world.
- Server-side saving. Rooms are saved in the browser.
- Billing of any kind.
- A production-ready install: TLS, shared history, authenticated quotas, observability and network and load tests are still missing.

Later there will be an official cloud that charges for having the same thing already running. No feature will be exclusive to it.

## Contributing

All the code accepts contributions. Start with [CONTRIBUTING.md](CONTRIBUTING.md) (Spanish, with a short English section at the end). Your first PR asks you to accept the [CLA](CLA.md). See also the [code of conduct](CODE_OF_CONDUCT.md). For vulnerabilities, read [SECURITY.md](SECURITY.md).

## License and trademark

The code is distributed under [AGPL-3.0-only](LICENSE). The name Jules Room, the logo and the Jules character are reserved: see [TRADEMARK.md](TRADEMARK.md). The decisions behind this model are in [docs/adr/0021-modelo-abierto.md](docs/adr/0021-modelo-abierto.md) (Spanish).
