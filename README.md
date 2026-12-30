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

Double-click **Host.cmd** for an invite-only game with friends. Enter approved guest emails, click **Start hosting**, then create your table. You can add bots and set up the game while the link is being prepared. Wait for **Copy invite** and **Copy passcode** to appear. Send the passcode separately. Keep the host window open and your PC awake.

This uses a [Cloudflare Quick Tunnel with email verification](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/#restrict-access-by-email). No Cloudflare account, domain, email server or router changes are needed. The launcher downloads and verifies the official Cloudflare executable via GitHub. It keeps host controls on the local PC and forwards only the guest server. The guest list is supplied to Cloudflare and is stored on your PC only if you select **Remember these emails**. Restart Host.cmd to change the list.

Cloudflare can take several minutes to publish a new address. The launcher waits up to 30 minutes on the same tunnel, checks for the email sign-in redirect and keeps invitations disabled until that check passes. If it fails, use **Reconnect** in the lobby. It never switches to an unprotected provider.

Online sessions are temporary. Refresh the same tab to reconnect. Shutting down the host ends the online match. A new tunnel has a different address and cannot restore a guest's old browser session. For local play or practice with bots, use **Play.cmd**.

See [PLAY.md](PLAY.md) for table setup and play.
