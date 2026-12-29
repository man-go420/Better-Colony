# Tidebound • private tables for 2–6 people

Install Node.js 22 or newer. Run Play.cmd on Windows or run node server.js and open http://127.0.0.1:3030. No package installation is needed. Run node --test test.js for the simulated match.

## Playing with friends

The default server is local only. To test alone, copy the invite into a separate browser profile or private window. Each player needs independent browser storage. Refresh to recover your seat in the same profile.

For internet invitations run one persistent Node service behind HTTPS with HOST=0.0.0.0 and the hosting provider's PORT. Start with npm start. Open the hosted address, enter a name and copy the invitation from the lobby. Share it only with friends. Anyone with the link can claim an open seat until the host starts. GitHub Pages alone cannot run the server.

## House rules

Choose a world, target (8/10/12/15), starting stock (1–3 per resource), bank rate (2–4 for one), player trading, longest route and beacons before starting. First to reach the target wins. Roll to collect, trade and build up to twice, then end your turn. Each island's number triggers its harvest. The tide grants a rotating guaranteed resource. Claiming a neighboring island places one road to the first adjacent holding in board order. An overseas settlement costs one extra grain. Tied routes earn no bonus.

## Prototype limits

Rooms live in memory and expire after 24 idle hours or a server restart. No bots, disconnect timers or host migration. A missing player must return to continue. Use a private deployment with access controls and rate limits before wider distribution. The host needs to provide its own HTTPS termination. The link contains a room ID only. Do not share your browser storage.

## Art and review

Gemini generated harbor.webp and worlds.webp and reviewed the trade acceptance excerpt. The six paintings form a 3 by 2 atlas. The client draws the animated weather, game pieces and board. Motion respects reduced-motion preferences and can be toggled per browser.
 
## Hosting a game night from Windows

Run Host.cmd instead of Play.cmd. It downloads the portable Cloudflare tunnel executable from the official GitHub release, verifies its published SHA-256 digest and checks that the temporary HTTPS address serves the game. Internet access to GitHub and Cloudflare is required. No permanent service is installed.

Keep the console address private. Use Copy invite after entering your name. Anyone with the invitation may join an available seat. The temporary server address exposes the game page, but opening new tables requires the host key. Leave the PC awake and the console running. Ctrl+C ends all games.

## Trading

After rolling, offer 1–9 units for 1–9 of a different resource. Choose everyone or one recipient. Terms are visible to the table. The first eligible acceptance settles the exchange. Pass removes your eligibility for that offer. Cancel before changing terms. Bank exchanges always use the displayed house rate for one unit.
