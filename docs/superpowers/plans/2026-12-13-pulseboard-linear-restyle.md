# PulseBoard Linear Restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: not started.** Do not begin until Task 0's mocks are approved. Decided 2026-12-13, not
> scheduled.

**Goal:** Give PulseBoard the approved Linear-based look on every screen. Then republish its
tickets so that each bug and each fix still applies on the restyled `main`.

**Architecture:** Most of the look lives in `web/app/globals.css`: the `@theme` tokens keep their
names and get Linear's values, and the `label`, `meter-*` and base rules get Linear's type. Shared
components that no ticket patch touches change freely. Files that ticket patches touch change only
where the design needs it, and those tickets' `bug.patch`/`reference.patch` are then regenerated on
the new `main`. The `qa` branch is republished as 1.1.0.

**Tech Stack:** Next.js 16, React 19, Tailwind CSS 4 (`@theme`, `@utility`), Recharts 3, Vitest,
the `bd` CLI of the catalog (build, verify, validate, publish), Playwright with axe in the ticket
gates.

**Spec:** [docs/project-designs.md § PulseBoard](../../project-designs.md#pulseboard-linear-decided-2026-12-13),
the approved mock [docs/designs/pulseboard/overview.html](../../designs/pulseboard/overview.html)
([image](../../designs/pulseboard/overview-desktop.png)) and the reference
[reference-linear-DESIGN.md](../../designs/pulseboard/reference-linear-DESIGN.md).

## Global Constraints

- The mock fixes the look, not the content. Every screen keeps its current content, data, texts,
  routes, `aria-*` labels and test ids.
- The goal of the month stays the **fourth indicator of the band**: label, percent, the money line,
  the stepped gauge and the pace line. Ticket `front-9` (PB-109) specifies exactly that card.
- Breakpoints, the 375px minimum width and the layouts at 1200px, 1024px and 900px stay as they
  are (README "One dark theme…" paragraph, ticket `front-8`).
- No color written by hand in `web/components` or `web/app/**/*.tsx`: colors come only from
  `@theme` tokens. Ticket `front-8`'s regression test `tokensOnly.test.ts` checks this in every
  other ticket's gate 1.
- Every text reaches 4.5:1. Linear's `ink-tertiary` `#62666d` (3.3:1) is never used for text.
- Fonts: `@fontsource-variable/inter@5.3.1` and `@fontsource-variable/jetbrains-mono@5.3.1`, both
  released 2026-12-06. Exact versions, from the npm registry, under `.npmrc`'s
  `min-release-age=7`. No `next/font/google` and no font from the web.
- Lavender `#5e6ad2` only on: the brand mark, the primary button, focus rings, and links in text.
- No real brand: no Linear name, logo or copy, here or in `DESIGN.md`.
- Ticket branches are never edited by hand: `bd build` owns them.

## Token map (`web/app/globals.css`, `@theme`)

| Token                    | Today     | New                                          | Linear role       |
| ------------------------ | --------- | -------------------------------------------- | ----------------- |
| `--color-surface`        | `#0b1016` | `#010102`                                    | canvas            |
| `--color-raised`         | `#111820` | `#0f1011`                                    | surface-1         |
| `--color-sunken`         | `#18212c` | `#18191a`                                    | surface-3         |
| `--color-lifted` (new)   | —         | `#141516`                                    | surface-2         |
| `--color-ink`            | `#e8eff6` | `#f7f8f8`                                    | ink               |
| `--color-soft` (new)     | —         | `#d0d6e0`                                    | ink-muted         |
| `--color-muted`          | `#8fa2b6` | `#8a8f98`                                    | ink-subtle        |
| `--color-border`         | `#1f2a37` | `#23252a`                                    | hairline          |
| `--color-border-strong`  | `#34455a` | `#34343a`                                    | hairline-strong   |
| `--color-brand`          | `#0b6f96` | `#5e6ad2`                                    | primary           |
| `--color-brand-soft`     | `#0f2c3a` | `#141516`                                    | surface-2         |
| `--color-brand-text`     | `#67d7f5` | `#828fff`                                    | primary-hover     |
| `--color-chart`          | `#38bdf8` | `#3e3e44`                                    | hairline-tertiary |
| `--color-chart-2`        | `#1f5f7a` | `#f7f8f8`                                    | ink (today's bar) |
| `--color-bar`            | `#080c11` | `#010102`                                    | canvas (top bar)  |
| `--color-pop-ink`        | `#06202b` | `#ffffff`                                    | on-primary        |
| `--color-ok`             | `#5fd39a` | `#27a644`                                    | semantic-success  |
| `--color-warn`           | `#f0c065` | `#f2c94c`                                    | PulseBoard's own  |
| `--color-warn-soft`      | `#2b2311` | `#241f0e`                                    | PulseBoard's own  |
| `--color-danger`         | `#ff8f86` | `#eb5757`                                    | PulseBoard's own  |
| `--color-info`           | `#8fbdf5` | `#828fff`                                    | primary-hover     |
| `--radius-panel`         | `4px`     | `12px`                                       | card              |
| `--radius-control` (new) | —         | `8px`                                        | button, input     |
| `--font-sans`            | Geist…    | `'Inter Variable', system-ui, …`             | Linear Text       |
| `--font-mono` (new)      | —         | `'JetBrains Mono Variable', ui-monospace, …` | Linear Mono       |

The accent uses of `chart` move to `brand`: the focus ring, the brand mark and the primary button.
The bars, sparklines and the gauge stay on `chart`, which is grey now.

## Review Focus

1. **Contrast on all four pages, every state** (hover, disabled, "Not set" goal, error panel):
   `front-8`'s gate 2 runs axe on Overview, Sales, Customers and Reports with the reference fix, so
   one faint text fails the publication. Tasks 2 and 6.
2. **Horizontal scroll at 375px**: the larger figures (40px) and the badges must still fit one
   indicator per row; `front-8`'s gate 2 checks it. Task 5 and Task 6.
3. **The goal card's other states**: "Not set" with its link, "Behind", and "December company
   goal · all regions" with a region chosen, which is the longest label in a narrow cell. Task 4.
4. **The API down**: `ErrorPanel` and `error.tsx` keep a readable `danger` and a working retry
   link. Task 4.
5. **Ticket texts that quote the old look**: `front-8` quotes contrast ratios and a page width, and
   `front-4` quotes kB of script. They must match what a player measures on the new branches.
   Task 8.

---

### Task 0: Mocks at 768px and 375px (approval gate)

**Files:**

- Create: `desktop/docs/designs/pulseboard/overview-768.png`, `overview-375.png`
- Modify: `desktop/docs/designs/pulseboard/overview.html` (responsive rules only)

- [ ] **Step 1:** Add the app's breakpoints to the mock: one indicator per row below 420px, two
      below 1024px; tables become blocks below 1024px; side panels under the main one below 1200px;
      tabs on their own row below 900px.
- [ ] **Step 2:** Render with headless Edge (`--window-size=768,…` and `375,…`) and check that
      nothing scrolls sideways.
- [ ] **Step 3:** Show both images and get them approved. **Stop here until they are.**

### Task 1: Work branch and `DESIGN.md` on `main`

**Files:**

- Create: `pulseboard/DESIGN.md`

- [ ] **Step 1:** `git -C pulseboard switch -c design/linear-look`. Write down the current `main`
      SHA as `OLD_MAIN`; Task 7 needs it.
- [ ] **Step 2:** Write `DESIGN.md` in the Stitch format of the reference (front matter with
      `colors`, `typography`, `rounded`, `spacing`; then Overview, Colors, Typography, Layout,
      Elevation, Shapes, Components, Do's and Don'ts, Responsive Behavior). Take PulseBoard's own
      token names and values from the token map above, plus the adaptations and chart choices of
      `project-designs.md`. It names Harbor & Pine and no real brand. **It must not mention tickets
      or bugs:** `main` goes into every ticket branch.
- [ ] **Step 3:** `npx prettier --check DESIGN.md` passes. Commit:
      `docs: DESIGN.md, the design system of PulseBoard`.

### Task 2: Tokens, fonts and base type

**Files:**

- Modify: `web/app/globals.css`, `web/app/layout.tsx`, `web/package.json`, `package-lock.json`
- Test: `web/app/theme.test.ts` (new)

**Interfaces:**

- Produces: the tokens of the token map, `font-mono` and `rounded-control` utilities, and the
  `label` utility as Linear's eyebrow. The later tasks use these names.

- [ ] **Step 1: Write the failing test** `web/app/theme.test.ts`. It reads `globals.css` and
      parses the `@theme` block.
  - `it('has the Linear values')`: `surface` = `#010102`, `raised` = `#0f1011`, `brand` =
    `#5e6ad2`, `chart` = `#3e3e44`, `radius-panel` = `12px`.
  - `it('keeps every text token at 4.5:1')`: compute the WCAG ratio of each pair. `ink`, `soft`,
    `muted`, `brand-text`, `ok`, `warn`, `danger` and `info` must each be ≥ 4.5 on `surface`,
    `raised`, `sunken` and `lifted`. `pop-ink` must be ≥ 4.5 on `brand`.
  - `it('loads no font from the web')`: `globals.css` and `layout.tsx` contain neither
    `fonts.googleapis` nor `next/font/google`.
- [ ] **Step 2:** `npx vitest run web/app/theme.test.ts`. Expected: FAIL on the values.
- [ ] **Step 3: Fonts.** `npm install -w web --save-exact @fontsource-variable/inter@5.3.1
@fontsource-variable/jetbrains-mono@5.3.1` and `npm uninstall -w web geist`. Import both at the
      top of `globals.css` (`@import '@fontsource-variable/inter';` and the same for
      jetbrains-mono). In `layout.tsx`, drop the `GeistSans` import and the `className` on `<html>`.
- [ ] **Step 4: Tokens.** Apply the token map.
  - Base rules: `body` 14px/1.5, letter-spacing `-0.05px`, tabular numbers. `h1` 28px, weight 600,
    letter-spacing `-0.6px`. `:focus-visible` outline in `var(--color-brand)`.
  - `@utility label`: 13px, weight 500, letter-spacing `0.4px`, no `text-transform`, color
    `muted`.
  - `meter-steps` keeps its steps on `sunken`; `meter-fill` uses `soft`.
  - Rewrite the header comment of `globals.css` to name the Linear-based design and point to
    `DESIGN.md`.
- [ ] **Step 5:** `npx vitest run web/app/theme.test.ts` passes. Then the whole suite, `npm test`.
- [ ] **Step 6:** Run `npm run lint`, `npm run format:check` and `npm run build -w web`. The
      install respected `.npmrc`: `package-lock.json` has only registry `resolved` URLs with
      integrity hashes.
- [ ] **Step 7:** Commit `feat(web): Linear tokens, Inter and JetBrains Mono`.

### Task 3: Shared components that no ticket patch touches

**Files:**

- Modify: `web/components/ui/Button.tsx`, `Panel.tsx`, `Segmented.tsx`, `Avatar.tsx`, `BarRow.tsx`,
  `Sparkline.tsx`, `StatusDot.tsx`, `ErrorPanel.tsx`, `web/components/shell/TopBar.tsx`,
  `Tabs.tsx`, `RegionPicker.tsx`, `web/components/overview/PeriodTabs.tsx`
- Test: the existing `ui.test.tsx` and `TopBar.test.tsx` (behavior unchanged)

The look of each piece comes from the mock and the reference (`btn`, `tabs`, `panel`, `badge` in
`overview.html`):

- [ ] **Step 1: `buttonClass`.** Use `rounded-control`, `px-3.5 py-2`, 14px weight 500, no
      uppercase and no tracking. `primary` is `bg-brand text-pop-ink border-brand`. `default` is
      `bg-raised border-border text-ink`, with `hover:bg-lifted`. Keep the signature.
- [ ] **Step 2: `Panel`.** No tinted strip under the title. The header is `px-6 py-5` with a
      `border-b`. The title is 22px weight 500, letter-spacing `-0.4px`, sentence case (`<h2>`
      without `label`). Add `shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]` on the section. That is
      an `rgb(…)` color, so put it in `globals.css` as `@utility panel-edge` and use the utility.
- [ ] **Step 3: Top bar.** 56px tall, `bg-bar`. The mark is on the left: `bg-brand`,
      `rounded-[6px]`, 22px. The tabs are centered as 14px links with `rounded-[6px] px-3 py-1.5`,
      and the active one gets `bg-sunken text-ink`. The day, the region picker (a `default`
      button look) and the avatar sit on the right. Below 900px the current two-row layout stays.
- [ ] **Step 4: `Segmented` and `PeriodTabs`.** Use Linear's pill toggle: a `rounded-full`
      border-box with `p-1`. The chosen option gets `bg-lifted text-ink` with an inset ring in
      `border-strong`. Drop the cyan underline.
- [ ] **Step 5: Small pieces.**
  - `Avatar`: `rounded-full`, `bg-sunken`, `border-border-strong`, `text-soft`.
  - `BarRow`: a `rounded-full` 4px track. The fill is `bg-chart`, or `bg-soft` for the leader
    (the existing first row).
  - `Sparkline`: stroke `soft` with no fill area.
  - `StatusDot` and `ErrorPanel`: tokens only.
- [ ] **Step 6:** Run `npm test` and `npm run lint`. Commit
      `feat(web): Linear buttons, panels, top bar and toggles`.

### Task 4: Overview pieces that ticket patches touch

**Files:**

- Modify: `web/components/ui/Indicator.tsx`, `web/components/overview/IndicatorBand.tsx`,
  `GoalCard.tsx`, `OverviewView.tsx`, `SalesChart.tsx`, `NoticeBar.tsx`, `LatestSales.tsx`,
  `web/components/ui/DataTable.tsx`, `web/components/ui/Pager.tsx`
- Test: `web/components/overview/OverviewView.test.tsx`, `SalesChart.test.tsx`, `ui.test.tsx`

Keep each edit to the lines the design needs. Every line changed here moves the context of
`front-2`, `front-4`, `front-5`, `front-6`, `front-8` or `front-9`, and Task 7 regenerates those
patches.

- [ ] **Step 1: `Indicator`.**
  - The value is 40px, weight 600, letter-spacing `-1px`, and 28px below `xs`.
  - The change is a status badge: `rounded-full border border-border bg-lifted px-2 py-0.5`. The
    `text-ok`/`text-danger`/`text-muted` logic stays as it is.
  - `pop` no longer tints the background or colors the value: lavender is not for data. Keep the
    prop, because `GoalCard` and `front-9` use it.
  - Padding becomes `px-6 pt-6 pb-5`.
- [ ] **Step 2: `IndicatorBand`.** The wrapper becomes `rounded-panel` (now 12px) and keeps its
      grid and breakpoint classes **character for character**, because `front-8`'s fix restores
      them.
- [ ] **Step 3: `GoalCard`.** Only the "Set the goal in Settings" link changes:
      `text-brand-text underline` stays, and it is now lavender. Check the three states by hand
      at 1440px and at 375px: not set, behind, and with a region chosen.
- [ ] **Step 4: `SalesChart`.**
  - Bars are `var(--color-chart)` with `radius={[2, 2, 0, 0]}`.
  - Today's bar is solid `var(--color-chart-2)`. Drop the `#pulse-today` hatch pattern and keep
    the legend in step.
  - The cursor fill is `var(--color-soft)` at 0.06.
  - Axis ticks are `var(--color-muted)` at 12px.
  - The daily-pace line, if the chart draws one, is dashed `var(--color-muted)`.
- [ ] **Step 5: `OverviewView`.** The page head becomes an `h1` (28px from Task 2) with the period
      line under it in `text-muted` at 14px, and the period tabs and Export on the right. The
      legend swatches follow Step 4. Panel order and content are unchanged.
- [ ] **Step 6: Tables and notices.**
  - `DataTable`: rows `py-3.5 px-6` and header cells in the `label` style. The row hover is
    `hover:bg-lifted` with no inset accent bar.
  - `Pager`: `text-muted` at 12px.
  - `NoticeBar`: a panel with a 32px icon tile (`bg-sunken border-border-strong`), a 16px
    weight-500 title and the body in `text-muted`.
  - `LatestSales`: times in `font-mono`.
- [ ] **Step 7:** `npm test` passes, with no assertion changed. If a test fails, the markup
      changed in a way the tickets may depend on: revert that part instead of editing the test.
- [ ] **Step 8:** Commit `feat(web): Linear overview`.

### Task 5: The other screens at three widths

**Files:**

- Modify (only if a screenshot shows a problem): `web/components/sales/*`, `customers/*`,
  `reports/*`, `settings/*`, `web/app/*/page.tsx`, `web/app/error.tsx`, `web/app/loading.tsx`

- [ ] **Step 1:** Run `npm run preview` with the database up (`bd with-services --file
services.json -- npm run preview`).
- [ ] **Step 2:** Take screenshots of Overview, Sales, Customers, Reports and Settings at 1440,
      768 and 375 px. Also capture the error page with the API stopped, and the goal "Not set"
      (clear it in Settings).
- [ ] **Step 3:** At each width, `document.documentElement.scrollWidth === innerWidth` on every
      page. Compare the Overview with the approved mocks.
- [ ] **Step 4:** Fix what the screenshots show, using tokens only. Commit
      `fix(web): the Linear look on every screen`.

### Task 6: Contrast check and the README

**Files:**

- Modify: `pulseboard/README.md` (the "One dark theme" paragraph and the stack line, if it names
  Geist)

- [ ] **Step 1:** Run axe's `color-contrast` rule (the same `AxeBuilder` call as `front-8`'s gate 2)
      on the four pages at 375 and 1440, against `npm run preview`. Expected: `[]`.
- [ ] **Step 2:** In the README, say that the theme follows `DESIGN.md`: a dark theme with
      lavender for the one primary action, Inter and JetBrains Mono. Keep the breakpoint sentence
      as it is.
- [ ] **Step 3:** Run `npm run lint`, `npm run format:check`, `npm test` and `npm run build`.
      Commit `docs: the README describes the new look`.
- [ ] **Step 4:** Open the pull request into `main`. Merge it after the `app` check is green and
      the screenshots of Task 5 are approved. Write down the new SHA as `NEW_MAIN`.

### Task 7: Move every ticket patch onto the new `main`

**Files:**

- Modify: `pulseboard-qa/tickets/<id>/bug.patch` and `reference.patch` for every ticket whose
  patch no longer applies

- [ ] **Step 1:** On `qa`, run `git switch -c publish/1.1.0`. For each ticket, run
      `git -C ../pulseboard apply --check` of its `bug.patch` on `NEW_MAIN`. Expected to fail:
      `front-4`, `front-8` and `front-9`; maybe also `front-2`, `front-5` and `front-6`. The `back-*`
      tickets should still apply.
- [ ] **Step 2: For each failing ticket.**
  1. Create a temporary worktree at `OLD_MAIN`.
  2. Apply `bug.patch` and commit it (call this `B`).
  3. Apply `reference.patch` and commit it (call this `R`).
  4. In a second worktree at `NEW_MAIN`, cherry-pick `B` and then `R`, resolving each conflict so
     that the bug and the fix do the same thing on the new markup.
  5. Write the new `bug.patch` as `git diff NEW_MAIN B'`, and the new `reference.patch` as
     `git diff B' R'`.
  6. Remove the worktrees.
- [ ] **Step 3: Rules for `front-8`.**
  - The bug keeps its two fixed widths and its two hand-picked greys.
  - Pick greys that stay below 4.5:1 on the new `raised` `#0f1011`: today's `#5b6b7d` is 3.49 and
    `#56677a` is 3.28, so they still work.
  - The fix restores `text-muted` and the band's responsive classes.
- [ ] **Step 4: Run the tickets.** `npm install`, then `npx bd build`, then `npx bd verify`.
      Expected for every ticket: gate 1 passes and gate 2 fails with the bug; both pass with the
      fix. Commit the regenerated `gate1/` and patches: `build: tickets on the Linear main`.

### Task 8: Ticket texts that quote the old look

**Files:**

- Modify: `tickets/front-8/ticket.{en,pt}.md`, `solution.{en,pt}.md`, `hints.{en,pt}.json`;
  `tickets/front-4/ticket.{en,pt}.md` if its numbers moved; `story.{en,pt}.json` if a line quotes
  the old look

- [ ] **Step 1: `front-8`.** On its buggy branch at 375px, measure:
  - the two contrast ratios (Lighthouse or the inspector's tooltip);
  - the page width (`document.documentElement.scrollWidth`).

  Replace `3.27:1`, `3.07:1` and `895 px` in both languages (`3,27:1` and `3,07:1` in pt). Update
  every class string that `solution.*` and `hints.*` quote, so it matches the regenerated
  patches.

- [ ] **Step 2: `front-4`.** Measure the compressed script of Settings on its buggy branch and on
      the fixed one, using the method in its ticket. If the 258 kB, 260 kB or 144 kB moved by more
      than 2 kB, update them. The 170 kB budget must still sit between the two, or gate 2 no longer
      separates bug from fix.
- [ ] **Step 3:** Search the tickets, story and review for `cyan`, `Geist`, `uppercase`, `4px` and
      `dark navy`. Fix any text that describes the old look.
- [ ] **Step 4:** `npx bd validate` passes. Commit `content: ticket texts match the new look`.

### Task 9: Publish 1.1.0

- [ ] **Step 1:** `npx bd publish --version 1.1.0`.
- [ ] **Step 2:** From the desktop, run `tools/play-project.sh pulseboard`: every ticket of both
      tracks reaches Done. The report lands in `desktop/pr-gate/`.
- [ ] **Step 3:** Open the pull request into `qa` with the report. Merge it after
      `project / validate` passes and a code owner approves: the merge tags `qa-v1.1.0`.
- [ ] **Step 4:** In `desktop/docs/project-designs.md`, set PulseBoard's status to "built
      (qa-v1.1.0)" and replace the Geist / cyan "Look today" cell.
