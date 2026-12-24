# @puzzmo/cli

Command-line tool for Puzzmo game developers. Authenticate, upload game builds, and create new game projects.

## Install

```bash
npm install -g @puzzmo/cli
```

## Commands

### `puzzmo login <token>`

Save a CLI auth token. Generate one from studio.puzzmo.com.

```bash
puzzmo login pzt-your-token-here
```

Run it once per team to save tokens for several teams. Logging in again for the same team replaces that team's token.

### `puzzmo games upload <dir>`

Upload a game build directory to Puzzmo. The game slug is read from `puzzmo.json` in the build directory.

```bash
puzzmo games upload dist/
```

The command collects all files in the directory, validates the `puzzmo.json`, computes a SHA from git (or file contents), and uploads them in batches.

### `puzzmo games validate [dir]`

Validate every `puzzmo.json` under `dir` (defaults to the current directory) against the schema, without uploading anything.

```bash
puzzmo games validate
```

> The older `puzzmo upload` and `puzzmo validate` (without `games`) still work as aliases, but the `puzzmo games …` forms are preferred.

### `puzzmo puzzles upload <path> --game <slug>`

Add puzzle files to the end of a game's puzzle pool. `path` is a single file or a directory of them. The daily scheduler takes files in filename order, so name them to sort in the order they should run.

```bash
puzzmo puzzles upload puzzles/october --game my-game
puzzmo puzzles upload puzzles/october --game my-game --dry-run
```

Every file is validated before any are uploaded; `--dry-run` stops after validation. Files are sent in batches of at most 100 files and ~900KB.

### `puzzmo repeat-play upload <dir> --game <slug> --pool-version <version>`

Add a folder of puzzles to a version of a game's repeat play pool. `dir` holds a folder per bucket, with puzzles numbered from 1 and no gaps, such as `easy/1.txt`.

```bash
puzzmo repeat-play upload puzzles/v1 --game my-game --pool-version v1 --dry-run
puzzmo repeat-play upload puzzles/v1 --game my-game --pool-version v1
```

`--dry-run` checks the folder without uploading it. Puzzles never change once stored, so running the command again only adds what's missing, whether that's the rest of an upload that stopped or new puzzles at the end of a bucket.

### `puzzmo game create [token]`

Interactive wizard to create a new Puzzmo game project.

```bash
puzzmo game create --name my-game --url https://example.com/game/
```

Options:

| Option            | Description                                               |
| ----------------- | --------------------------------------------------------- |
| `[token]`         | Optional access token (runs `puzzmo login` automatically) |
| `--name <name>`   | Game name                                                 |
| `--url <url>`     | Source URL to import                                      |
| `--agent <agent>` | LLM agent: `claude`, `codex`, `gemini`, `none`            |

The wizard:

1. Downloads the source HTML page and assets
2. Detects installed LLM coding agents
3. Installs migration skills via the Vercel skills ecosystem
4. Runs each skill through the selected agent with build verification
5. Commits after each successful step

## Configuration

Config is stored in `~/.puzzmo/config.json`, one entry per team on each server:

```json
{
  "tokens": [{ "source": "api.puzzmo.com", "token": "pzt-..." }]
}
```

Tokens can also come from the environment, which replaces the config file entirely:

| Variable                | Description                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `PUZZMO_TOKEN`          | A team access token                                                                      |
| `PUZZMO_TOKEN_<NAME>`   | Additional tokens, so one environment can cover several teams (e.g. `PUZZMO_TOKEN_ACME`) |
| `PUZZMO_API_URL`        | Server those tokens belong to (defaults to `https://api.puzzmo.com`)                     |
| `PUZZMO_API_URL_<NAME>` | Server for `PUZZMO_TOKEN_<NAME>` specifically                                            |

`<NAME>` is only a label — each token states its own team, and the CLI picks the token whose team matches the game's `puzzmo.json`.

## Also available via

```bash
yarn create puzzmo game
```

This uses the `create-puzzmo` package which forwards to `puzzmo game create`.
