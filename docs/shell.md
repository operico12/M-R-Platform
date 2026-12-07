# Icon-rail layout (preview)

Ope's redesign of the navigation, header and page transitions. It is a **preview behind a flag**: the classic layout stays the
default, every screen is unchanged, and only the shell around them is new. Pages are moved over one at a time after Ope has seen this.

Turn it on with `?shell=new` on the address (kept on this device); "Try the new layout" in the classic account panel does the same,
and "Back to the classic layout" in the new avatar panel undoes it. `?liquid=1` adds the liquid pill (below).

## Layout

| Part | What it is |
|---|---|
| Rail | A slim, floating, dark, fully rounded bar (56 px, inset from the edge). Icons only, a tooltip on hover or focus. Search at the top (Ctrl K), then Status board, Today, Assets, Analyse, Improve, Data, Admin. The active area is a white pill. A red dot on Today shows open alerts. |
| Pill tabs | A centred pill bar with the pages of the chosen area. The active tab is a solid black pill with white text (light pill in the dark theme). Pressing an area opens the page you last used in it. |
| Header cluster | Site chip (green dot, amber when the data is over 15 minutes old; a site list when there are several sites), theme button, bell with a red dot, avatar (account panel: who you are, the demo role picker, sign out). |
| Page header | Large title, an optional meta line, optional stat chips and aside, an action, and an optional third level of small pill tabs (`PageHeader` `tabs`, `PillTabs size="sm"`). The Status board uses the title, a meta line and the TV wall action; other pages still show their own heading. |
| Content | White cards with a 18 px radius and a soft shadow on a light grey page. One accent (red-orange) for key numbers, alerts and the primary action. Black for active states. Status colours stay green, amber and red. |

The areas and their tabs come from `packages/core/src/shell-nav.ts`, built on the main menu's page list. The test checks that every
menu page is in exactly one area, so a page cannot be reachable in one layout and lost in the other. Pages with nothing to show
(an empty plant) are left out of the tabs, as in the menu.

## Status board

The Status board in this layout is the calm board described in [status-board.md](status-board.md) (one header line, one summary strip, one filter row, the down
units as the table, units that are up folded into one line). It replaced the first version, which repeated the same numbers in chips, a gauge and cards.
**TV wall** opens TV mode, which already hides the rail and tabs and shows every unit on one screen without scrolling. `Gauge` and `StatChip` stay in the kit for other pages.
In this layout the unit panel (flag sheet) opens from the right instead of as a centred dialog.

## Motion (all of it off under "reduce motion")

| What | How |
|---|---|
| Tab pill | The black pill slides to the chosen tab: a measured transform, 300 ms, ease-out. |
| Liquid pill (`?liquid=1`) | Two blobs stretch from the old tab over the new one and draw in, through an SVG blur and threshold filter. Off by default. |
| Page change | The old page fades and blurs out in 150 ms, the new one fades in; its cards rise one after another (50 ms apart, first 12), and the first 14 table rows fade in in turn. |
| Data entry | `Gauge` and `StatChip` count up (not used on the Status board any more); line charts draw their line (the chart library's own animation); the first 14 table rows fade in. |
| Theme | A circle of the new theme grows from the bottom-left corner (View Transitions API; a plain change in browsers without it). |

Code: `apps/web/src/shell/` (`Shell2.tsx` the shell, `PillTabs.tsx`, `PageHeader.tsx`, `Gauge.tsx`, `StatusHeader.tsx`, `motion.tsx` the motion
utilities, `shell2.css`). All styles are scoped under `.shell2`.

## Tablet and phone

Under 1180 px the pill bar moves under the logo and scrolls sideways if it is too wide. Under 900 px the padding tightens. Under 640 px the rail
becomes a floating bar along the bottom.

## Not done yet

Other pages keep their own headings and colours inside the new frame. The old Menu's pins and recent pages are not in the new layout (search and the
last-used page in each area replace them for now). Both are for after Ope has chosen.

## Torch light, no scrollers, Performance and Downtime as one page

- **Rail:** dark pill (`#1c1f25`). The active area has no white circle. A teal torch (a glowing bar on the left edge and a beam widening to the right) slides between areas in 500 ms with a slight bounce, and the icon glows. The red alert dot, tooltips, keyboard access and routes are unchanged. On a phone the rail is along the bottom and the torch becomes a small glowing bar under the icon.
- **Top bar:** dark pill of text tabs with the same teal light, softer, shining down from the top edge onto the selected tab. It slides between tabs, and the tabs rise in with a 55 ms stagger when the main area changes. Reduced motion: no slide, no bounce, no rise.
- **No scrollers:** tables never scroll inside their own box; the page scrolls. (A very wide table can still scroll sideways.)
- **Performance** is one page: the weekly overview (three headline numbers, four smaller ones, then the charts) with the downtime summary under it. **Reliability** is its own tab. `#/analysis` links open the Performance page.
- **Order on the rail:** Status board, Analyse, Assets, Improve, Admin, Today.
- **Data** is no longer an area: Data import and Data quality are tabs under **Admin**. The rail has six areas.

## No-sign-in demo link

Add `?demo=1` to the app address (for example `https://your-app/?demo=1`) to open the built-in synthetic demo with no sign-in and no database,
even on a deployment that has a database configured. It runs in the browser, so it loads at once and cannot time out. It opens in the new layout
by default. The flag lasts for that browser tab; `?demo=0` ends it. Nothing typed in it is saved to any database.
