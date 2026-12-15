# SyncModules_TestClient

Browser test client for [SyncModules](https://github.com/paulviville/SyncModules). It has no dependencies and no build step.

```
npx serve .
```
Open the page and click **Run**.

## Modes
- **memory**: every peer is a `ModulesRegistry` in the page. They are connected through `TestPeers`, an in-memory copy of `SyncModules_Server` for one instance:
	- the server-side registry applies each payload, then relays it to the other peers;
	- joining peers get the registry state and then each module's state;
	- joining peers send their own states, like `ClientManager` does.

	Every message goes through a JSON round trip.
- **live**: the same tests run against a server started with `node ./index.js` in `SyncModules_Server`. Each test creates its own instance (`INSTANCE_ADD`), so you don't need to restart the server. Networks remove their instance when done (`INSTANCE_REMOVE`), which needs the `refactor` server or later: older servers crash on it. The `Server` tests only run in live mode. Tests that need the server registry or the global message log only run in memory mode.

Query parameters: `?mode=memory|live&url=ws://localhost:3000&filter=Switch&failures=1&autorun=1`.

## Layout
| File | Role |
|---|---|
| `TestRunner.js`, `Assert.js` | test runner (`describe` / `it`, async) and assertions (`equal`, `deepEqual`, `contains`, `throws`) |
| `TestPeers.js`, `LivePeers.js`, `Network.js` | in-memory and live peer networks with the same interface; `withNetwork( context, n, fn )` picks the one for the current mode |
| `WireScenarios.js` | for each module type, a fixed list of synced changes, plus the code that records them |
| `tests/*.test.js` | test files, listed in `tests/index.js` |
| `tests/fixtures/wire.json` | reference payloads (see below) |

Adding a test file: export a default `function ( { describe, it } ) { ... }` and add the file to `tests/index.js`. To limit a test to one mode, pass `{ modes: [ "memory" ] }` as the third argument of `it`.

## Wire fixtures
`tests/fixtures/wire.json` holds the payloads sent by SyncModules `89f079e` (`main`, before the refactor) for every scenario. Timestamps are removed and random UUIDs are replaced with `<uuid:n>` tokens. The Wire compatibility tests check two things:
- **output**: the current code sends the same commands, to the same modules, with data that contains the recorded data (extra keys are allowed);
- **input**: the current code accepts the recorded payloads, both commands and `SET_STATE`, and sends nothing back, except the replies a scenario declares in `replies` (PingModule answers `PING` with `PONG`).

Entries added after the refactor: `DisplaysModule` (re-recorded), `OCameraModule`, `NoteModule`, `PingModule`, `AvatarModule`, `AudioModule` and `ModuleCore tags` (on a ScalarModule). They were recorded from the `refactor` code, with `Date.now` pinned by `atTime` where the payload carries a time. PositionalAudioModule is experimental and has no entry.

Steps marked `knownBug` were corrected by hand because the old code sent something broken there (see the step's note). Steps marked `changed` were edited by hand for an intended wire change ( the note says which ).

**Record fixtures** shows what the current code sends. Only overwrite `wire.json` on purpose, when the reference wire format changes.
