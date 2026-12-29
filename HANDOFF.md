# Better Colony multiplayer playtest checkpoint

Use the latest main branch. The older upload instructions below are historical.

## Completed

- Ran real browser tabs for 3, 4, 5 and 6 players through both setup rounds and at least the first dice roll. The five-seat test stopped after the first production roll. No browser match was played through victory.
- Checked public discovery, code entry, invite links, password rejection, capacity, simultaneous readiness, seat recovery, lobby settings, live chat, paid roads, trading, bank exchange, robber selection, partner actions, development cards, dice motion, duels, pacts, blackjack and side bets across the sessions. The six-player room enabled all 15 optional rules.
- Fixed seat identity on refresh, lobby reindexing, in-game leave and reconnect, six-tab connection contention, rejected team changes, panel dismissal, construction feedback, partner prompts and blackjack controls. A new tab can explicitly resume a saved seat or join as a guest. The same tab resumes on refresh.
- Added four regression tests. All 47 tests passed with npm test. Earlier simulation reports cover the engine and server separately. They do not measure browser coverage.
- Temporary test rooms were disbanded.

## Continue testing

Run npm test and launch node server.js on loopback port 3030 if needed. Use separate tabs and disposable rooms. Finish a browser match through victory and verify the result on every seat. Check late-game controls, forced discards, city upgrades, token spending, valid blackjack splits, development cards, timed play, animation cleanup, reduced motion, narrow layouts and network interruptions. Verify copy invite and solo preview. Recheck partner knight instructions in the browser. Host transfer and kick have server tests but no lobby buttons in this build. Record what was actually observed, fix reproducible bugs, add regression tests, and clean up test rooms.

---

## Historical notes

# Better Colony artwork update

December 29, 2026

The game now selects one 5 × 6 terrain atlas by environment and clips one 200 × 200 cell per tile. Worlds 6–30 use individual backdrops. Worlds 0–5 retain worlds.webp. The lobby previews the selected dice and board style. The mockups do not change live dice values or board geometry.

Optional rules use the supplied blackjack table, card art, effects, casino icons, rule tokens, crown and team frame badges. The drawn pier remains in use. Keep harbor-pier.png in the project root for future use. The four coastal pictures and their source sheet are in future-art.zip. Redundant world, board and dice master sheets remain in the original upload.

Extract into the project root and run npm start using Node 22 or newer. Keep local game state private. This archive omits saved rooms and adds the state file to .gitignore. The artwork changes preserve the supplied rules engine. The supplied game includes additional rules and lobby features compared with GitHub main at 6759130.

## Verification

All 63 root images were served with matching bytes and MIME types and decoded successfully. All 37 tests passed on three consecutive runs after fixing Supply Relay input handling, updating the browser mock and testing the dynamic harbor and world limits. The bank test now sets explicit port types instead of relying on a random draw. Browser layout and animation timing still need visual verification.
