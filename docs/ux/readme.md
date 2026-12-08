---
title: UX mockups
---

# UX mockups

The `canvas/` directory holds a static mockup of every screen in the plan.
Open `canvas/index.html` in a browser to see them all at once, scaled to fit the window, with a link to each screen at full size.
Each screen is drawn at 1366 by 768, the smallest Chromebook display.
The screens are generated from a shared sample class so the grid, report card, and trends screens agree with each other.

Regenerate after editing anything under `canvas/src/`:

```sh
node docs/ux/canvas/generate.mjs
```

The generator modules are `data.mjs` (the sample class and the grade computations the mockups display), `chrome.mjs` (colors, controls, and the top bar), and one module per screen.
The subject palette is the validated categorical set from the data visualization guidance and always appears with a name, code, or emoji.
