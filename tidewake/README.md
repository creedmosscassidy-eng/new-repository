# Tidewake

A pirate ship battle game that runs in the browser: sail the lagoon and the atoll (mind the giant squids), sink raiders, harpoon sharks,
beat the warship and the Kraken, then find your way out of Pirate's Cove. Collect gold and spend it at Brine's Beach Shack
and Atoll Abe's Outpost (the whaler or the steel hull: you can only have one).

**Play:** open `index.html` in a browser, or visit this repository's GitHub Pages site.

| Control | Action |
|---|---|
| W A S D / arrows | Sail |
| Mouse | Aim |
| Left click | Cannon |
| Hold right click | Harpoon (hold longer to throw further) |
| 1 | War-shot (once you've won it) |
| 2 / 3 | Whaler: throw / toggle auto (if you bought him) |
| P / M / F / Q | Pause / mute / full screen / menu (with music and effects volume) |

These are the default controls: every one of them can be rebound to any key or mouse button in **Menu → Change controls**, and your choice is remembered.

## Multiplayer

Menu → **Multiplayer**: one player hosts and gets a four-letter code; up to three friends join with it.

- **Battle**: every ship for itself in a rocky arena with a few sharks. Last ship afloat wins the round; best of 3. Everyone has the war-shot.
- **Co-op campaign**: sail the levels together. Gold is shared and the host does the shopping for the whole fleet. If every ship sinks, the level starts again; a ship that sinks comes back half-patched on the next level.

The host's browser runs the game and sends everyone else snapshots. Players connect browser to browser with PeerJS, or through the Me Tanks relay (see `../relay/`, which only accepts this site's address). Two windows of the game on one computer can also play together, which is handy for testing.

Finish the campaign to unlock a level select and a level builder (choose the waters and how many foes and hazards to face).

On phones: drag on the left side to sail, tap the water to fire, and use the on-screen harpoon and war-shot buttons.

The music is chiptune covers of traditional sea shanties (Drunken Sailor, Wellerman, Leave Her Johnny, Santiana),
and the Kraken fight uses the finale theme of Dvořák's Symphony No. 9 "From the New World" (public domain).
Everything, including the art and sound, is made in this one file; there's nothing to install.
