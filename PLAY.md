# Tidebound • private tables for 2–6 people

Install Node.js 22 or newer. Run Play.cmd on Windows or run node server.js and open http://127.0.0.1:3030. No package installation is needed. Run node --test test.js for the simulated match.

## Playing with friends

The default server is local only. To test alone, copy the invite into a separate browser profile or private window. Each player needs independent browser storage. Refresh to recover your seat in the same profile.

For internet invitations run one persistent Node service behind HTTPS with HOST=0.0.0.0 and the hosting provider's PORT. Start with npm start. Open the hosted address, enter a name and copy the invitation from the lobby. Share it only with friends. Anyone with the link can claim an open seat until the host starts. GitHub Pages alone cannot run the server.

## House rules and turns

The host selects the world, victory target, supplies, bank rate, trading, route bonus and beacons. Starting a match shuffles terrain and number discs independently. Two to four captains play on 19 tiles, five or six on 37. The preview is illustrative.

Roll two dice. Matching settlements produce one and cities two, except on the robber island. On non-seven turns the active captain also receives the rotating tide bonus. On seven, players holding more than seven supplies select half (rounded down) to discard. The roller moves the robber to a different island and takes one random supply from a rival there if possible.

Select an island. One timber reserves a neighboring island with a road. One grain completes its settlement. Combine both steps in one action or cross open water with an extra grain. Roads attach to the first eligible neighbor in board order. Upgrade settlements to cities or add beacons. Each settlement, upgrade and beacon scores one point. When enabled the unique longest route of four links or more adds two. You have two builds per turn.

Players receive live personalized snapshots and a periodic backup sync. The table activity feed and chat are shared. Motion can be disabled locally.

## Prototype limits

Rooms live in memory and expire after 24 idle hours or a server restart. No bots, disconnect timers or host migration. A missing player must return to continue. Use a private deployment with access controls and rate limits before wider distribution. The host needs to provide its own HTTPS termination. The link contains a room ID only. Do not share your browser storage.

## Art and review

Gemini generated harbor.webp and worlds.webp and reviewed the trade acceptance excerpt. The four resource images are in terrain.webp. The six paintings form a 3 by 2 atlas. The client draws the animated weather, game pieces and board. Motion respects reduced-motion preferences and can be toggled per browser.
 
## Hosting a game night from Windows

Run Host.cmd instead of Play.cmd. It downloads the portable Cloudflare tunnel executable from the official GitHub release, verifies its published SHA-256 digest and checks that the temporary HTTPS address serves the game. Internet access to GitHub and Cloudflare is required. No permanent service is installed.

Keep the console address private. Use Copy invite after entering your name. Anyone with the invitation may join an available seat. The temporary server address exposes the game page, but opening new tables requires the host key. Leave the PC awake and the console running. Ctrl+C ends all games.

## Trading

After rolling, offer 1–9 units for 1–9 of a different resource. Choose everyone or one recipient. Terms are visible to the table. The first eligible acceptance settles the exchange. Pass removes your eligibility for that offer. Cancel before changing terms. Bank exchanges always use the displayed house rate for one unit.

## Guest portraits

Choose a selfie, adjust the crop if needed, then join. The browser crops and posterizes the image locally. Only the 64 by 64 RGB portrait goes to the game server. No AI account or external image service is involved. Portraits are recognizable, accessible to anyone with their unlisted image URL and kept in memory until room expiry or shutdown. Returning seats skip setup. Hosts can preview a portrait before creating a table or skip it to use their initial.

## Live leaderboard

Choose victory points, longest route, current cities or completed player trades. Ties share rank. Each accepted trade counts once for both partners. Bank swaps are excluded. Rankings reset each match.
