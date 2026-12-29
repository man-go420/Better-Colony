# Better Colony artwork update

December 29, 2026

The game now selects one 5 × 6 terrain atlas by environment and clips one 200 × 200 cell per tile. Worlds 6–30 use individual backdrops. Worlds 0–5 retain worlds.webp. The lobby previews the selected dice and board style. The mockups do not change live dice values or board geometry.

Optional rules use the supplied blackjack table, card art, effects, casino icons, rule tokens, crown and team frame badges. The drawn pier remains in use. Keep harbor-pier.png in the project root for future use. The four coastal pictures and their source sheet are in future-art.zip. Redundant world, board and dice master sheets remain in the original upload.

Extract into the project root and run npm start using Node 22 or newer. Keep local game state private. This archive omits saved rooms and adds the state file to .gitignore. The artwork changes preserve the supplied rules engine. The supplied game includes additional rules and lobby features compared with GitHub main at 6759130.

## Verification

All 63 root images were served with matching bytes and MIME types and decoded successfully. All 37 tests passed on three consecutive runs after fixing Supply Relay input handling, updating the browser mock and testing the dynamic harbor and world limits. The bank test now sets explicit port types instead of relying on a random draw. Browser layout and animation timing still need visual verification.
