# The marks

Two marks, one hand: `greatbook` is the product, Doublespaced is the studio that publishes it.
`identity.html` is the specification — geometry, color, clear space, minimum sizes, and the reasoning for each.
Open it in a browser rather than reading it here; it renders every asset beside the numbers that describe it.

`source/` is the original Figma export, unmodified, and is the one thing in this folder that cannot be regenerated.
Everything in `assets/` is derived from those outlines: the letterforms were never redrawn, only repositioned and recolored.

## Which file to use where

The base files are `currentColor` with `fill="none"` on the root, and the `-themed` pair additionally reads `--gb-accent`.
Those only follow the theme when the SVG is **inlined in the DOM**.
An SVG loaded through `<img>` is an isolated document: `currentColor` and custom properties from the page never reach it, it falls back silently, and on a dark background the result is a wordmark you cannot read.

So inside the app the marks are a React component — `src/ui/components/brand.tsx` — and not an import or an `<img>`.
For anywhere CSS cannot reach, use the files with the values baked in:

| Where                          | File                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| In the app, any surface        | `src/ui/components/brand.tsx`, drawn from the `-themed` files           |
| Favicon, PWA icons, installers | `greatbook-icon-tile.svg`, rasterized by `scripts/make-icons.mjs`       |
| A maskable PWA icon            | `greatbook-icon-maskable.svg` — more padding, not the same file smaller |
| An `<img>` or a CSS background | the `-blue` and `-blue-dark` pair, swapped by media query               |
| On a blue ground               | `greatbook-lockup-white.svg`; the two-tone split cannot survive there   |

## What the app ships

`public/icon.svg` and the PNGs beside it are all written by `node scripts/make-icons.mjs` from the two tiles here.
`src-tauri/icons/` is regenerated from the rasters that script leaves in `brand/build/`, by `node scripts/make-desktop-icons.mjs`.

That second script runs `pnpm tauri icon` twice, because macOS wants a different file from everything else.
Apple's grid puts the body of an app icon at 824 of 1024 and leaves the rest transparent, and the dock draws every icon at the same box, so a tile filling its canvas comes out looking a quarter larger than its neighbours.
`icon.icns` is therefore made from `icon-1024-macos.png`, which is the same drawing inset to that grid; the `.ico` and the Windows Store tiles keep the full-bleed `icon-1024.png`, since those are meant to go edge to edge.

The tiles are drawn square and `identity.html` says to leave them that way, on the grounds that every platform applies its own rounding.
That is true of exactly the two places the script keeps square — the maskable icon, which Android crops to a circle over its own backdrop, and `apple-touch-icon`, which iOS rounds itself and which comes out notched if it arrives pre-rounded.
Everywhere else nothing masks anything: a browser tab shows the favicon as given, and macOS has never rounded an app icon, so a flat square is the one that looks foreign there.
So the script puts a 12-of-64 radius on those and the drawing stays square.
Rounding is not the whole of what macOS wants, though — that is the inset above, and the two were conflated here for a while.
The website repository serves its own copies of two files from here, marked as derived where they land.
