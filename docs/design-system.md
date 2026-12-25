# Clak's design system

What the pages of the app, the page of `clak-daemon` and the Android app have in common, and
what stays the system's own.

## The rule

**The same Clak, at home on each system.** What Clak means is the same everywhere; what the
system owns stays the system's.

| The same everywhere | The system's own |
| --- | --- |
| Color roles and what they mean | Font, and the reader's text size |
| The wire: solid is a permission, dashed a question, red a block | Controls, navigation, back gesture |
| The order of a question: who, what, on which program, for how long | Window material, notifications |
| The words: Allow once, Deny, Block | Size of what is touched or clicked |
| The mark and the state labels | The user's accent, where the system offers one |

A question must read the same on every system: it is where the user decides, so a difference
there is a safety problem and not a matter of taste.

## Where the values are

The first part of `ui/clak.css`, up to the line "the pages", is the only place where a color of
Clak's is written, light and dark, and where sizes and motion have their names.

Each file has one job:

| File | What it decides |
| --- | --- |
| `ui/clak.css` | The variables, then the parts every window uses |
| `ui/panel.css`, `consent.css`, `editors.css`… | Where those parts go in a window, and what only that window has |
| `ui/form.css` | A server's form and its page's address (`ui/src/lib/question/`), in the app and in `clak-daemon` |
| `ui/daemon/daemon.css` | The page of `clak-daemon`, with the names of the app's buttons (`accent`, `link danger`) |
| `ui/src/lib/icons.ts` | The drawing of the icons and of Clak's mark, not their size or color |
| `ui/src/lib/components/` | The markup of the parts more than one place draws, with the classes above |

The components choose classes and give data; they write no style, and have no `<style>` for what
is shared. The exception is a position that depends on the screen: the menu and the scroll bars.
The app's policy (`csp` in `tauri.conf.json`) refuses a `style` attribute.

The windows not migrated to Svelte yet draw the same parts with `ui/panel-kit.js`, `ui/clak.js` and
`ui/icons.js`. Until they are gone, a change to an icon or to a part is made in both places.

| Who | How it gets them |
| --- | --- |
| The app's pages (`ui/*.html`) | They load `clak.css` |
| The page of `clak-daemon` | The build puts that part before `ui/daemon/daemon.css` (`ui/vite.daemon.config.ts`) |
| Android | `node scripts/android-colors.mjs` writes `colors.xml`; CI fails when they differ |

Android's sizes are its own, in `android/app/src/main/res/values/dimens.xml`.

### Colors

| Role | Meaning |
| --- | --- |
| `accent`, `accent-text` | The main action, what is in use |
| `text`, `quiet`, `faint` | Text, from the most to the least important |
| `solid`, `card`, `stroke`, `subtle` | Surfaces and their edges |
| `ok` | Allowed, connected |
| `caution`, `caution-bg` | A question, something to look at |
| `danger` | A block, a refusal, a destructive command |

`agent-1` … `agent-7` are for an agent without an icon, `brand` for the mark, `on-color` for what is
written on them. Shadows have a name too: `shadow-control`, `shadow-raised`, `shadow-menu`.

Motion is `fast`, `normal` and `arrive`, with the curve `ease`; the scripts read them from here.

State is never told by color alone: a word or the line's style goes with it.

### Sizes

In px on the desktop, dp or sp on a phone.

| Variable | Desktop | Phone |
| --- | --- | --- |
| `space-1` … `space-6` | 4, 8, 12, 16, 20, 24 | The same |
| `space-half`, `space-1-half`, `space-2-half`, `space-3-half` | 2, 6, 10, 14 | The same |
| `radius-small`, `radius`, `radius-card` | 4, 6, 10 | The same |
| `text-label` | 11 | 12, scaled |
| `text-small` | 12 | 14, scaled by the user's setting |
| `text-body` | 14, Mac 13 | 16, scaled |
| `text-title` | 20, Mac 19 | 28, scaled |
| `icon-small`, `icon-button`, `icon-normal`, `icon-large`, `icon-display` | 12, 14, 16, 20, 28 | |
| `text-page`, a page's title | 28, Mac 22 | |
| `window-top`, `window-side` | 20 and 24, Mac 34 and 22 | |
| `target`, the height of what is clicked | 32, Mac 28 | 48 on Android, 44 on iOS |

The page of `clak-daemon`, often read on a phone, has the phone's `text-label`, `text-small` and
`text-body`.

The half steps are for what is dense: rows, small buttons, labels. The three radii go by what
they round: `radius-small` a label or what sits inside another box, `radius` a button, a field or
a row, `radius-card` a card, a notice or a menu.

New rules use these variables. A plain number stays only where the shape asks for it:

- pills and round marks, whose radius is half their height;
- a logo, the wire, and what lines up with them to the pixel;
- what lines up with something next to it, such as the text under a tile.

What holds an icon sets `--icon` to one of the five sizes. Where the Mac differs from Windows, prefer
another value for a variable, under `html.mac` in `clak.css`, to a second rule.

## Parts

Before you write a rule, look for its part in `clak.css`, and use its component where there is one:

| Class | What it is | Component |
| --- | --- | --- |
| `notice` with `info`, `warn`, `err` or `ok` | Something to know, with its mark | `Notice` |
| `badge`, `tag` | A state; a label for what is always so | `Badge`, `EffectMark`, `Tag` |
| `plain` | A button without a button's look: a row, a title | `ClickRow` for a row that opens |
| `icon-button`, with `plain` | A button that is only an icon | `IconButton` |
| `segmented` | A choice among a few | `Segmented` |
| `tile` with `size-…` | A program's or an agent's icon | `Tile`, `ProgramTile`, `AgentTile` |
| `count` | How many, next to a title | |
| `wired`, `wire` | The wire between an agent and its programs | |

The parts of the panel's pages have theirs too: `PageTitle`, `Crumbs`, `Section`, `Setting`,
`Switch`, `Groups`, `Empty`. Their style is in `ui/panel.css`.

## Windows' contrast themes

With a contrast theme, Windows replaces every color with the user's and removes backgrounds and
shadows. The rules are in `@media (forced-colors: active)`, at the end of each style sheet:

- what only a background told apart (a warning, a badge, a bar) gets a line, as an `outline`, so
  that nothing moves;
- what is chosen, and the main button, take `Highlight` and `HighlightText`, with
  `forced-color-adjust: none`: without it the system covers their text;
- a mark made only of a background (a dot, the switch's thumb) takes a system color.

To see them without Windows, use Chrome's developer tools: **Rendering → Emulate CSS media
feature forced-colors**.
