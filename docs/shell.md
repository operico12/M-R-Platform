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
| Page header | Large title, stat chips (round icon, big number, small label), an aside (the gauge), the primary action as a red pill, and an optional third level of small pill tabs (`PageHeader` `tabs`, `PillTabs size="sm"`). Only the Status board has one so far; other pages still show their own heading. |
| Content | White cards with a 18 px radius and a soft shadow on a light grey page. One accent (red-orange) for key numbers, alerts and the primary action. Black for active states. Status colours stay green, amber and red. |

The areas and their tabs come from `packages/core/src/shell-nav.ts`, built on the main menu's page list. The test checks that every
menu page is in exactly one area, so a page cannot be reachable in one layout and lost in the other. Pages with nothing to show
(an empty plant) are left out of the tabs, as in the menu.

## Status board header

Title, four chips and the gauge use the board's own helpers, so they match its tiles: **Units up** (the Operational status, which includes
standby and parked), **Units down** (scheduled plus unscheduled, with the unscheduled count), **PA today** (the "PA so far today" of the
shift strip, KPI dictionary PA), **Open actions** (open and in progress). The gauge is units operational ÷ units. Nothing here is a new KPI.
**TV wall** opens TV mode, which already hides the rail and tabs and shows every unit on one screen without scrolling.

## Motion (all of it off under "reduce motion")

| What | How |
|---|---|
| Tab pill | The black pill slides to the chosen tab: a measured transform, 300 ms, ease-out. |
| Liquid pill (`?liquid=1`) | Two blobs stretch from the old tab over the new one and draw in, through an SVG blur and threshold filter. Off by default. |
| Page change | The old page fades and blurs out in 150 ms, the new one fades in; its cards rise one after another (50 ms apart, first 12), and the first 14 table rows fade in in turn. |
| Data entry | The gauge counts up and its ticks fill; stat chips count up; line charts draw their line (the chart library's own animation). |
| Theme | A circle of the new theme grows from the bottom-left corner (View Transitions API; a plain change in browsers without it). |

Code: `apps/web/src/shell/` (`Shell2.tsx` the shell, `PillTabs.tsx`, `PageHeader.tsx`, `Gauge.tsx`, `StatusHeader.tsx`, `motion.tsx` the motion
utilities, `shell2.css`). All styles are scoped under `.shell2`.

## Tablet and phone

Under 1180 px the pill bar moves under the logo and scrolls sideways if it is too wide. Under 900 px the padding tightens. Under 640 px the rail
becomes a floating bar along the bottom.

## Not done yet

Other pages keep their own headings and colours inside the new frame. The old Menu's pins and recent pages are not in the new layout (search and the
last-used page in each area replace them for now). Both are for after Ope has chosen.
