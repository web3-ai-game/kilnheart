# Contributing

Bug reports, balance ideas, new maps, better effects, translations: all welcome. You don't need permission to start on something small. For anything big, open an issue first so we can agree on the direction before you spend a weekend on it.

Using AI tools is fine. Most of this game was written with Claude. You are still responsible for testing what you send.

## Set up

Follow "Run it" in the [README](README.md). Open http://localhost:8090, change a file, reload. There is no build step.

## House rules

- **No npm packages and no build tools.** If you think one is needed, open an issue first.
- **Game rules stay free of rendering.** `js/battle.js`, `ai.js`, `maps.js`, `save.js` and `shop.js` run in both the browser and Node, so they can't touch the DOM or Three.js.
- **The server decides.** Never trust a position, damage number or balance sent by the client.
- **Numbers live in `js/data.js`.** If you change balance, run `node test/sim.mjs` and paste the win rates into the pull request.
- **Text comes in three languages.** Source strings are in Traditional Chinese, with English and Japanese in `js/dict.js`. If you can't write one of them, say so in the pull request and we'll fill it in.
- **Only assets you have the right to share.** Your own work, CC0 or public domain. Nothing ripped from other games. List the source and license in the pull request.

## Before you open a pull request

```bash
node test/rules.mjs
node test/economy.mjs
node test/clip.mjs
node test/net_test.mjs --no-load
node --expose-internals --no-warnings test/i18n.mjs
```

For anything visual, add a before and after screenshot, and check it at phone size too (390 x 844).

## How changes get merged

The live game is deployed from a private working copy, and this repository is synced from it. Accepted pull requests are merged here and then carried over, so your commit and your name stay in the history. It may take a little while before a merged change shows up on the live site.

## Good places to start

- Smoke from explosions looks almost solid black on Meridian Plaza (the night map)
- Hazards for the maps that don't have one yet
- Testing on phones and browsers we don't own
- Japanese wording, reviewed by a native speaker

## Security

Please don't post exploits, account problems or cheats in a public issue. Use "Report a vulnerability" on the repository's Security tab.

## License of contributions

By contributing you agree that your code is released under [AGPL-3.0](LICENSE) and your art and audio under [CC BY-NC 4.0](LICENSE-ASSETS.md), the same as the rest of the project.
