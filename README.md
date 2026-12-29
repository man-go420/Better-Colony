# Better Colony

A private browser-based strategy game for 3-6 players. Originally developed as Tidebound.

## Run locally

Install Node.js 22 or newer. Run Play.cmd or `npm start`, and visit http://127.0.0.1:3030. No application dependencies are required. Run `npm test` for engine, board, portrait, HTTP and UI smoke tests.

Create a custom pixel captain, open a table, copy the invitation, and invite friends. Each player needs independent browser storage. Refresh to recover your seat in the same browser.

## Game options

The host chooses one of six animated backgrounds and a Sea or Space map terminology theme. Resource IDs are consistent across environments: timber, brick, fiber, grain, ore (displayed as Rock). Barren tiles yield nothing. The optional Supply Relay rotates a weighted spotlight toward trailing players and highlights their connected ports; this version does not award resources or change trade rates.

Build roads on edges and settlements at intersections, collect resources, trade, and upgrade. Five or six players use the larger 30-hex board and paired turns. A partner acts without rolling or player trading. Win by reaching 10 points on your own action slot.

The sea and space themes currently use the existing artwork; new environment paintings and additional terrain variants are not included.

## Hosting and limits

Run Host.cmd to host a temporary private game over HTTPS. Keep its host URL private and share only the room invitation. GitHub Pages alone cannot run the Node server. Rooms live in memory and expire after 24 idle hours or restart. No bots, host migration or disconnect recovery beyond reconnecting with the same seat yet. For wider distribution, add appropriate access controls and rate limits.

See [PLAY.md](PLAY.md) for table setup and play.
