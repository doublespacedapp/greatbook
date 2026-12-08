# Screenshots for the install tutorial

The tutorial at `src/ui/install/install-tutorial.tsx` shows a teacher where to click to put
Greatbook in its own window. Each step can carry one picture, and the pictures are
screenshots of the browser's own menus, which the app cannot draw for itself.

Drop them in this folder under the names `src/ui/install/steps.ts` asks for:

| File                        | What it should show                                                       |
| --------------------------- | ------------------------------------------------------------------------- |
| `chrome-address-bar.png`    | Chrome's address bar, with the install icon at its right-hand end visible |
| `chrome-install-dialog.png` | Chrome's install dialog, open, with the Install button visible            |
| `edge-address-bar.png`      | Edge's address bar, with the install icon at its right-hand end visible   |
| `edge-install-dialog.png`   | Edge's install dialog, open, with the Install button visible              |

A name with no file behind it is not an error. The step keeps its words and the picture
removes itself, so the tutorial works before any of these exist and goes on working when a
browser is redesigned and one is removed.

Guidance for the pictures themselves:

- Around 900 pixels wide is plenty; they are shown inside a dialog no wider than that.
  Larger files cost a teacher's download for no gain.
- Crop tightly to the thing being pointed at. A whole desktop screenshot shrinks the icon
  to nothing on the screen it is meant to help someone find.
- Take them at the default browser zoom and in the light theme.
- They are deliberately left out of the offline bundle (see `globIgnores` in
  `vite.config.ts`), because a teacher reading how to install the app has just loaded it
  and is online.
