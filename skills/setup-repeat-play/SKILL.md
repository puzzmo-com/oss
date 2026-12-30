---
name: setup-repeat-play
description: Set up repeat play for a game (playing it over and over, outside the daily), fill its puzzle pool, and open it to players, using the workshop.puzzmo.com MCP
---

# Set Up Repeat Play

Repeat play is a second way to play a game: one puzzle after another, for as long as the player likes, next to the daily or instead of it. This skill gets the game's client ready for it, sets it up on Puzzmo, and fills the pool its puzzles come from.

The user can see and change the same settings themselves on the game's Repeat play page in Workshop.

Puzzmo turns repeat play on team by team. If a tool answers that the team can't make repeat play games yet, stop and tell the user to ask for it in the Discord (https://discord.gg/uXHmSbmEEq).

## Finding the token

The user's access tokens live in `~/.puzzmo/config.json` as `pzt-`-prefixed JWTs. Read every token, call the `list_accessible_games` MCP tool with all of them, and use the one whose games include the `game.slug` from the user's `puzzmo.json`. If none match, ask the user to create a token in Workshop (team Settings → Access Tokens).

## Steps

1. Call `get_repeat_play`. If `config` isn't null the game is already set up, so change only what the user asked for.

2. Decide where puzzles come from:
   - **Generated**: the game makes its own, in the client. Nothing to upload.
   - **Pool**: Puzzmo hands the game a puzzle at boot and another each time it asks. Pick this when puzzles are written by hand, are slow to generate, or need checking first.

3. Make the client handle repeat play:
   - `gameReady()` returns `mode: "repeatable"`. In a pool game, `puzzleString` and `puzzleKey` are the first puzzle; in a generated one they're null.
   - For the next puzzle, a pool game calls `sdk.requestPuzzle({ buckets, exclude })`, with the player's recent keys as `exclude`. Leave `buckets` out to draw from all of them.
   - On a win call `sdk.completeRepeatableRun({ puzzleKey })`, not `gameCompleted()`.
   - Keep unlocks and other progress in `sdk.storage`, not `updateGameState()`, which needs a daily puzzle.
   - Log rounds with `sdk.rounds` so a player who reloads gets their puzzle back. The `add-achievements` prompt covers this.

   Then upload the build with `npx @puzzmo/cli games upload`.

4. Call `set_repeat_play` with no `publicAt`. The game is now set up, and closed to players.

5. For a pool game, upload the puzzles:
   - Write them to disk in a folder per bucket, numbered from 1 with no gaps: `puzzles/v1/easy/1.txt`, `puzzles/v1/easy/2.txt`. Buckets are what the game asks for by name, such as one per difficulty. Generate the files with a script rather than writing them out yourself; pools often hold thousands.
   - Run the game's own parser or solver over every puzzle first. Puzzmo stores them as they are, and a stored puzzle can never be changed.
   - Run `npx @puzzmo/cli repeat-play upload puzzles/v1 --game <slug> --pool-version v1`, with `--dry-run` first to check the folder without uploading it. No MCP tool uploads these, and `upload_puzzles` is for the daily's pool, so if you have no shell, ask the user to run it.
   - If it stops partway, run the same command again. Puzzles already stored are left alone.
   - Check the counts it ends with against what you meant to upload, then call `use_repeat_play_pool_version`.

6. Ask the user to play it at `playURL`, signed in to puzzmo.com as a member of the team. Signed out, or in an account that isn't on the team, the page says "No game found" until it's public. To let someone outside the team try it first, make them an invite in Workshop (team Settings → Beta invites).

7. When they're happy and give you a date, pass it to `set_repeat_play` as `publicAt`. Everyone can play from then on, so never pick the date yourself. `notPublicBecause` lists anything still in the way.

## Joining a genre

Puzzmo's genres, such as `cards`, give a game the achievements that games of its kind share. `get_achievement_genres` says what each is for and which facts the server bundle has to report. If the user wants the game in one, pass `genres` to `set_repeat_play`. It replaces the whole list, so include any the game is already in.

## Changing a pool

- **More puzzles**: add files to the same folder, carrying on the numbering, and run the same upload command again. Then call `use_repeat_play_pool_version` with that version again to take them in.
- **A bad puzzle**: add its key (such as `v1/easy/17`) to `poolRetiredKeys`, sending the keys already on the list too, since the call replaces it.
- **Anything bigger**: upload a new version and switch to it. The old version's retired keys are cleared.

## Closing it

Pass an `endDate` to `set_repeat_play`, or a null `publicAt` to take it back to the team at once. Taking a game out of repeat play altogether is done by Puzzmo.
