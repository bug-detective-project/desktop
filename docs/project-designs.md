# The look of each game project

Every game project looks different from the others. A player who moves from SupportDesk to
PulseBoard should feel that they changed companies, not only data. This page says how a project
gets its look, and records the look each project has.

## Where a look comes from: a DESIGN.md

A project's look starts from a `DESIGN.md` of
[VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md). Each one is a
plain-text design system written for coding agents: colors with their roles, the type scale, radii,
spacing, components, do's and don'ts and responsive rules, analyzed from a real product's public
site. Coding agents read it and build screens that follow it.

1. **Shortlist references.** Pick two to five `DESIGN.md` files whose mood fits the project's
   domain, and that differ from the looks already taken (see the table below). Read each one whole
   (`https://raw.githubusercontent.com/VoltAgent/awesome-design-md/main/design-md/<folder>/DESIGN.md`).
2. **One mock per reference, followed strictly.** Build the same screen (the project's main one,
   with realistic data) once per reference, token by token, at desktop width. Strict mocks make the
   comparison fair: a mixed mock hides what each reference really looks like.
3. **Choose, then adapt for an internal tool.** The references describe marketing sites; the game
   projects are internal business apps. Once one is chosen, take out what only a landing page
   needs and keep the rest strict:
   - no footer, no hero, no call-to-action banners, no "product screenshot" frames or breadcrumbs
     that repeat the navigation;
   - a compact page header and even spacing between panels (the references' 64–128px section
     rhythm is for scrolling pages);
   - where the file has no guidance (charts, warning and error states, dense tables), choose from
     its own tokens and write the choice down in the project's record below.
4. **Mocks at 768px and 375px** of the adapted design, approved like any mock (see
   [Adding a game project](adding-a-project.md#before-you-start)).
5. **The project's own `DESIGN.md`.** Write the adapted design system, with the project's names
   and values, at the root of the project's `main`, so the agents that build and fix the app follow
   it. It describes the made-up company's design system: it names no real brand.

### Rules

- **No real brand.** Only the made-up company's names appear: no logo, wordmark, product name or
  copy of the brand the reference was analyzed from.
- **Open fonts, bundled.** Use the open substitute the reference names for its proprietary fonts,
  installed from the npm registry (`@fontsource-variable/*`) under the project's
  [dependency rules](adding-a-project.md#rules-every-project-follows): no font loaded from the web.
  Load them so they never swap in after the first paint (in Next.js, `next/font/local` with
  `display: 'optional'`): a late font re-wraps text and moves the layout, which a gate that measures
  layout shift counts against the player (it failed `front-2` of PulseBoard).
- **Contrast.** Every text reaches WCAG AA (4.5:1). Some references have text colors below it
  (Linear's `ink-tertiary` is 3.3:1 on its panels): those are kept for borders and decoration only.
- **A palette no other project uses**, checked against the palette table of the planning
  documents, as before.
- **Licenses.** The repository is MIT, but a file may carry its own lines: Mixpanel's names a
  getdesign.md license and asks to keep its `analyzedBy`, `source` and `license` lines. Read the
  front matter of the chosen file and keep what it asks for in the project's `DESIGN.md`. A copy of
  a reference file or a font kept in this repository goes with its license and author (see
  [designs/pulseboard/README.md](designs/pulseboard/README.md)).

## The projects

| Project     | Look today                                                   | Reference `DESIGN.md` | Status                               |
| ----------- | ------------------------------------------------------------ | --------------------- | ------------------------------------ |
| SupportDesk | Light slate with blue `#2563eb`, system fonts                | none yet              | to choose                            |
| LibraryDesk | Light, teal `#0e7490` with a dark rail, Inter                | none yet              | to choose                            |
| CartWorks   | Warm light grey, near-black brand and gold accent, Inter     | none yet              | to choose                            |
| GymDesk     | Light lilac, purple `#4a1d5f` with lime `#c8f03c`, Inter     | none yet              | to choose                            |
| PulseBoard  | Near-black with lavender `#5e6ad2`, Inter and JetBrains Mono | `linear.app`          | built 2026-12-14, published as 1.1.0 |

## PulseBoard: Linear (decided 2026-12-13)

**Decision.** PulseBoard takes the look of `design-md/linear.app/DESIGN.md`, adapted for an
internal tool. The approved mock is [designs/pulseboard/overview.html](designs/pulseboard/overview.html)
([image](designs/pulseboard/overview-desktop.png)); the reference file is kept next to it as
[reference-linear-DESIGN.md](designs/pulseboard/reference-linear-DESIGN.md).

**Why.** The current look was not liked: the screens were too dense (small uppercase labels,
panels packed together) and the charts and type were weak. Five strict mocks of the Overview were
compared: Mixpanel, Stripe, Linear, Wise and PostHog. Linear was chosen.

**What is kept from the reference:**

- Near-black canvas `#010102`; panels on a ladder of surfaces (`#0f1011`, `#141516`, `#18191a`)
  with 1px hairlines `#23252a`, a faint white top edge and no drop shadows.
- Lavender `#5e6ad2` only on the brand mark, the one primary button (Export) and focus rings;
  everything else is grey ink (`#f7f8f8`, `#d0d6e0`, `#8a8f98`).
- Inter (the file's substitute for Linear's own face) at 600 with negative tracking for headings
  and numbers, 400 for text; JetBrains Mono for times, dates, ranks and other machine values.
- Buttons with 8px corners (never pills); panels 12px; status badges as small pills; the period
  selector as the file's pill toggle.

**What was adapted for an internal tool:** no footer, no breadcrumb bar inside the main panel, no
call-to-action banner for the goal (a normal panel), a 28px page title instead of the 40px display,
and 24px between every panel.

**Choices where the file has no guidance:** chart bars in dark blue `#3e63a5` (asked for in review;
the mock had `#3e3e44`) with today's bar in `#f7f8f8`;
days without a sale as dashed outlines; the daily pace for the goal as a dashed grey line; up
changes in the file's success green `#27a644`. The file has no red or amber; PulseBoard still needs
them for errors and warnings, so it adds `danger` `#eb5757` and `warn` `#f2c94c` (5.5:1 and 12:1
on the panels), used only for those states.

**Not decided by the mock.** The mock's data and some of its content are illustrative: the real
app keeps its own content. In particular the goal of the month stays the fourth indicator of the
band, with its gauge and its pace line, because ticket PB-109 (`front-9`) is built on that.

**Built (2026-12-14).** The [restyle plan](superpowers/plans/2026-12-13-pulseboard-linear-restyle.md)
landed in PulseBoard's pull request #7 and the tickets were rebuilt on it for the 1.1.0
publication. Changes made while building it:

- On desktop, Sales and Customers fill the screen and their table scrolls inside its panel; on
  tablets and phones the page scrolls as before.
- The figures of the indicators scale with their card, so a long amount never leaves it.
- The fonts load through `next/font/local`, preloaded, with `display: 'optional'` (pull request
  #9). With the fontsource `@font-face` rules (`swap`) a font landing after the first paint
  re-wrapped the overview's notice on a phone and moved every panel 20px, which failed the gate
  of `front-2` with the reference fix applied. A new look must keep fonts that never swap in late.
