# Sleigh Bandit

**He stole Santa's gifts. Now he has to outrun him.**

A 3D endless runner for the browser in the spirit of Temple Run. You play a boy who swiped Santa's sack of presents and is sprinting down a snowy mountain road on Christmas night. Santa is right behind you — keep your lead, dodge the obstacles, grab the gifts, and see how far you can get before the big guy catches up.

Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). All models, textures, effects, music, and sound effects are generated procedurally in code — there are no external asset files.

## Play

```bash
npm install
npm run dev
```

Open the printed local URL (default `http://localhost:5173`). For a production build:

```bash
npm run build
npm run preview
```

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Switch lane left / right | `A` / `D` or `←` / `→` | Swipe left / right, or on-screen arrows |
| Jump over crates | `W`, `↑`, or `Space` | Swipe up, or **Jump** button |
| Slide under candy arches | `S` or `↓` | Swipe down, or **Slide** button |
| Pause / resume | `P` or `Esc` | Pause button |
| Mute / unmute | `M` | Speaker button |
| Start / run again | `Enter` or `Space` | Tap buttons |

## How it works

- **Three lanes, endless road.** Speed ramps from 15 to about 29.5 units/s as you cover ground. The world scrolls toward you while the runner stays near the middle of the screen.
- **Santa's Gap.** The meter at the top is your lead over Santa. It slowly drains as he gains on you, and drops sharply (1.9 points) whenever you hit something. Gifts top it up a little. If it reaches zero, Santa catches you.
- **Obstacles.**
  - *Wooden gift crates* — jump over them. Rainbow gift arcs hang over the crates as a reward for a well-timed leap.
  - *Candy-cane ice arches* — slide under them.
  - *Snowmen and giant gift stacks* — blocked lanes, so switch lanes to get around them.
  - Rows are procedurally generated with conflict checks so a jump and a slide are never demanded in the same lane back-to-back. After a hit you get a short invulnerability window and a brief stumble.
- **Presents & Star Cookie Rush.** Gifts add score, a small lead boost, and build a collection streak (ten in a row earns a bonus). The golden **star cookie** starts a seven-second rush: double score on gifts, a gift magnet that pulls presents from nearby lanes, a longer lead, and speed lines to match.
- **Getting caught.** When the gap runs out, the camera swings around as Santa grabs the sack. Your score, distance, gift count and personal best are shown, with the best score stored in `localStorage`.
- **Extras.** Pause on tab switch/window blur, mute preference is remembered, keyboard and touch/swipe controls, responsive HUD, and reduced-motion support.

## Project layout

```
index.html           Screen markup: HUD, overlays, touch pad, SVG icons
src/
  main.js            Boot + font/style imports
  game.js            Game loop, state machine, input, spawning, collisions, camera
  world.js           Sky dome, aurora, mountains, road, snow, lighting, streamed scenery
  props.js           Procedural obstacles, pickups, decor and shared materials
  characters.js      Procedural boy and Santa models with run/jump/slide/catch poses
  textures.js        Canvas-generated textures and sky shader
  audio.js           Web Audio music loop + synthesized sound effects
  ui.js              HUD / overlay / toast / flash presentation helpers
  style.css          Full responsive interface styling
scripts/
  test.mjs           Automated browser gameplay + mobile checks (Playwright)
  visual.mjs         Staged close-up screenshots for visual QA
  shot.mjs           Quick smoke screenshot script
```

## Development checks

The scripts in `scripts/` drive real Chrome through `playwright-core`. Start the dev server first, then:

```bash
node scripts/test.mjs    # functional checks + screenshots into scripts/out
node scripts/visual.mjs  # staged visual QA shots
```

Update the `CHROME` path at the top of those scripts if Chrome lives elsewhere on your machine.

## Performance notes

- Rendering uses `EffectComposer` with `UnrealBloomPass` for glowing lanterns, gifts and icicles, plus ACES tone mapping and soft shadows.
- Pixel ratio is capped (2 on desktop, 1.7 on touch devices) and bloom is slightly lighter on touch devices. Shadow-casting scenery is streamed in and out as you run.
- For smoother results on phones, play in landscape.
