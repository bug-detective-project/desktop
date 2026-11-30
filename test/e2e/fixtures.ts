import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from '@playwright/test';
import { expect } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { PROJECT_CHOICE_FILE } from './global-setup.ts';
import type { ProjectChoice } from './global-setup.ts';

/** The id of the project the e2e tests play: Smoke Desk, made for the app's own tests. */
export const PROJECT_ID = 'smokedesk';
/** Smoke Desk's qa folder for these tests, chosen by global-setup.ts (the local worktree or the pinned publication). */
export const projectQa = (JSON.parse(readFileSync(PROJECT_CHOICE_FILE, 'utf8')) as ProjectChoice).qaDir;

export interface Launched {
  app: ElectronApplication;
  page: Page;
  close: () => Promise<void>;
}

/**
 * Launches the built app (pnpm run build) with the fake runtime: prerequisites and QA outcomes
 * come from the scenario, content comes from the local Smoke Desk qa folder (../smokedesk-qa,
 * listed in a projects catalog file passed with BUGDETECTIVE_CATALOG_FILE, so the tests never
 * download). `catalog` replaces that catalog's projects; `catalogText` writes the file as is.
 * `catalogFile: false` leaves the variable out, so the Development settings apply; `localCatalog`
 * (an object, or text written as is) is the catalog.local.json the app starts with.
 */
export async function launch(
  scenario: object = {},
  options: {
    userData?: string;
    env?: Record<string, string>;
    catalog?: object[];
    catalogText?: string;
    catalogFile?: boolean;
    localCatalog?: object | string;
  } = {},
): Promise<Launched> {
  // A data folder with a space and non-ASCII characters, like C:\Users\João Silva\AppData\Roaming.
  const userData = options.userData ?? (await mkdtemp(join(tmpdir(), 'João Silva e2e-')));
  const catalogFile = join(userData, 'test-catalog.json');
  await writeFile(
    catalogFile,
    options.catalogText ??
      JSON.stringify({ projects: options.catalog ?? [{ id: PROJECT_ID, qaDir: projectQa, starter: true }] }),
  );
  if (options.localCatalog !== undefined) {
    await writeFile(
      join(userData, 'catalog.local.json'),
      typeof options.localCatalog === 'string' ? options.localCatalog : JSON.stringify(options.localCatalog),
    );
  }
  // ELECTRON_RUN_AS_NODE (set when started from some editor processes) would turn Electron into plain Node.
  const { ELECTRON_RUN_AS_NODE: _ignored, ...parentEnv } = process.env;
  const app = await electron.launch({
    args: [resolve(import.meta.dirname, '..', '..')],
    env: {
      ...parentEnv,
      BUGDETECTIVE_E2E: '1',
      BUGDETECTIVE_USER_DATA: userData,
      BUGDETECTIVE_E2E_SCENARIO: JSON.stringify(scenario),
      ...(options.catalogFile !== false && { BUGDETECTIVE_CATALOG_FILE: catalogFile }),
      ...options.env,
    },
  });
  const page = await app.firstWindow();
  return {
    app,
    page,
    close: async () => {
      await app.close();
      if (!options.userData) {
        await rm(userData, { recursive: true, force: true });
      }
    },
  };
}

/**
 * Simulates a change made outside the app on the fake runtime (src/main/index.ts exposes it in
 * e2e mode): Docker Desktop stopping, or `npm run dev` started or stopped in the VS Code terminal.
 */
export async function simulate(
  app: ElectronApplication,
  change: {
    docker?: 'running' | 'notRunning';
    devServerUp?: boolean;
    workspaceLost?: boolean;
    dbResetFails?: boolean;
    dependenciesMissing?: boolean;
    dockerOs?: 'linux' | 'windows';
    dockerMemoryBytes?: number;
    freeDiskBytes?: number | null;
    sshAgent?: boolean;
    githubCredential?: boolean;
  },
): Promise<void> {
  await app.evaluate((_electron, value) => {
    (globalThis as unknown as { bugDetectiveFake: { simulate(change: unknown): void } }).bugDetectiveFake.simulate(
      value,
    );
  }, change);
}

/** Passes the checklist and unlocks the first ticket. */
export async function startFirstTicket(page: Page): Promise<void> {
  await page.getByTestId('start-playing').click();
  await takeNextTicket(page);
  await page.getByTestId('board').waitFor();
  await page.getByTestId('card-1').waitFor();
}

/** The task the app runs for a move: starting a ticket resets the workspace and reseeds the data first. */
const MOVE_TASK = { inProgress: 'starting', inQa: 'qa' } as const;

/**
 * Drags a card to an allowed column and checks that the board reacted: its status or attempt
 * count changed, or the app started the move's own task (a project whose data takes seconds to
 * reseed moves the card only when the start is over). Native HTML5 drag and drop driven by
 * Playwright occasionally loses a drop; the drag is retried and the retry is logged, so the flake
 * stays visible in the output.
 */
export async function dragCard(page: Page, ticket: number, column: 'inProgress' | 'inQa'): Promise<void> {
  const card = page.getByTestId(`card-${ticket}`);
  const busy = () => page.evaluate(async () => (await window.bugDetective.snapshot()).busy);
  const before = { status: await card.getAttribute('data-status'), text: await card.textContent(), busy: await busy() };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await card.dragTo(page.getByTestId(`column-${column}`));
    try {
      await expect
        .poll(
          async () =>
            (await card.getAttribute('data-status')) !== before.status ||
            (await card.textContent()) !== before.text ||
            (before.busy !== MOVE_TASK[column] && (await busy()) === MOVE_TASK[column]),
          { timeout: 3000 },
        )
        .toBe(true);
      // Registered by its task alone: the card moves when the task is over, and callers count on the move.
      if ((await card.getAttribute('data-status')) === before.status && (await card.textContent()) === before.text) {
        await expect(card).not.toHaveAttribute('data-status', before.status ?? '', { timeout: 5 * 60_000 });
      }
      return;
    } catch {
      console.warn(`drag of card ${ticket} to ${column} was not registered (attempt ${attempt}), retrying`);
    }
  }
  const toasts = [
    ...(await page.getByTestId('toast-error').allTextContents()),
    ...(await page.getByTestId('toast-info').allTextContents()),
  ];
  throw new Error(
    `Dragging card ${ticket} to ${column} had no effect${toasts.length ? ` (toasts: ${toasts.join(' | ')})` : ''}`,
  );
}

/** The flags inside `scope` are exactly these languages', in order, and every one has loaded (they are bundled: no network). */
export async function expectFlagsLoaded(scope: Locator, languages: readonly string[]): Promise<void> {
  const flags = scope.locator('img[data-testid^="flag-"]');
  await expect(flags).toHaveCount(languages.length);
  await expect
    .poll(() =>
      flags.evaluateAll((images) =>
        images.map((image) => [image.dataset.testid, (image as HTMLImageElement).naturalWidth > 0]),
      ),
    )
    .toEqual(languages.map((language) => [`flag-${language}`, true]));
}

/** Opens "Get next assignment ▾" and picks a track (front by default). */
export async function takeNextTicket(
  page: Page,
  track: 'front' | 'back' | 'fullstack' = 'front',
  button = 'next-assignment',
): Promise<void> {
  await page.getByTestId(button).click();
  await page.getByTestId(`next-assignment-${track}`).click();
}
