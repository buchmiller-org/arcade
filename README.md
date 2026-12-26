# The Arcade

A collection of 17 retro-neon browser arcade games built with pure static HTML, CSS, and JavaScript.

## Running Locally

```sh
./scripts/serve.sh
# or
npx -y serve -l 3000
# or
python3 -m http.server 3000
```

Then open `http://localhost:3000/`.

## Validation

Before committing changes, run:

```sh
python3 scripts/check.py
```

## Contributing (for AI Agents)

See [AGENTS.md](AGENTS.md) for conventions and [`.agents/workflows/add-arcade-game.md`](.agents/workflows/add-arcade-game.md) for adding new games.
