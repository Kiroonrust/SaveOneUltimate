# Super Smash Songs Brawl Ultimate

An original "keep one, drop the rest" music elimination game.
Pick your favourite song out of each group until only one champion remains.

Made for a custom, niche song list (see `data/songs.json`, coming in Prompt 2).
Audio previews and cover art come from the public iTunes Search API (Prompt 2/4).

## Stack
- Vanilla HTML / CSS / JS, no build step
- ES modules, so serve it over HTTP (e.g. `npx serve .` or GitHub Pages)

## Structure
```
index.html          app shell (screens: start, game, results)
css/tokens.css      design tokens (colours, type, spacing)
css/base.css        reset + global styles
css/components.css  buttons, panels, cards, HUD
js/main.js          entry point, screen router
data/               song list (Prompt 2)
```

## Roadmap
1. Foundation and design (this commit)
2. Data format and iTunes loader
3. Core game logic
4. UI and playback
5. Results and sharing
6. Friend-friendly customization
7. Polish and deploy

## Design direction
Dusk city at night: deep teal-black background, warm amber and soft cyan neon accents,
thin glowing panel borders, wide-tracked uppercase labels, subtle scanlines and glow.
Inspired by the *mood* of atmospheric game menus, with all artwork and layout original.
