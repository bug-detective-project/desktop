/**
 * Drives the real app (real Docker, VS Code and content) through the whole game, on Windows or Linux/WSL 2,
 * with Smoke Desk, the project made for these tests (two services, two databases, three declared
 * ports): checklist, unlock, VS Code attach, the three ports answering, QA fail, hints, solution,
 * fix, QA pass, review, Done, for its front ticket and its back ticket; restart during QA; export,
 * volume deletion and restore.
 *
 *   pnpm run test:real-runtime
 *
 * Uses the real "bugdetective-*" Docker resources, and a fresh data folder per run.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { dragCard, takeNextTicket } from '../e2e/fixtures.ts';
import { closeAttachedWindows, finishOnboarding } from './onboarding.ts';
import { workspaceDir } from '../../src/main/services/workspace.ts';

const root = resolve(import.meta.dirname, '..', '..');
// The Smoke Desk qa folder: a worktree of its qa branch, next to the ../smokedesk clone.
const smokedeskQa = resolve(root, '..', 'smokedesk-qa');
const DOCKER =
  process.platform === 'win32' ? 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe' : 'docker';
const CONTAINER = 'bugdetective-workspace';
const WORKSPACE = workspaceDir('smokedesk');
/** Smoke Desk's two tickets, in the order the loop plays them. */
const TICKETS = [
  { ticket: 1, id: 'front-1', track: 'front' },
  { ticket: 2, id: 'back-1', track: 'back' },
] as const;

const docker = (...args: string[]) => execFileSync(DOCKER, args, { encoding: 'utf8' });
const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

async function open(userData: string): Promise<{ app: ElectronApplication; page: Page }> {
  const { ELECTRON_RUN_AS_NODE: _ignored, ...parentEnv } = process.env;
  // A catalog of Smoke Desk alone, read from its local qa folder (it is not in the official catalog).
  const catalogFile = join(userData, 'smokedesk-catalog.json');
  await writeFile(catalogFile, JSON.stringify({ projects: [{ id: 'smokedesk', qaDir: smokedeskQa, starter: true }] }));
  const app = await electron.launch({
    args: [root],
    env: { ...parentEnv, BUGDETECTIVE_USER_DATA: userData, BUGDETECTIVE_CATALOG_FILE: catalogFile },
  });
  const page = await app.firstWindow();
  return { app, page };
}

/** Installs whatever the environment panel lists, if it is shown. */
async function installEnvironment(page: Page) {
  await page.getByTestId('nav-dashboard').click();
  const report = await page.evaluate(() => window.bugDetective.refreshEnvironment());
  if (!report.ready) {
    await expect(page.getByTestId('environment-panel')).toBeVisible();
    const started = Date.now();
    await page.getByTestId('install-environment').click();
    // The download runs in the install modal, which stays open with its log until "Close".
    const modal = page.getByTestId('install-modal');
    await expect(modal.getByTestId('install-modal-close')).toBeVisible({ timeout: 30 * 60_000 });
    await expect(modal.getByTestId('install-modal-error')).toHaveCount(0);
    await modal.getByTestId('install-modal-close').click();
    await expect(page.getByTestId('environment-panel')).toHaveCount(0);
    log(`environment installed in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }
}

async function cardStatus(page: Page, ticket: number, status: string, timeout = 10 * 60_000) {
  await page.getByTestId('nav-board').click();
  await expect(page.getByTestId(`card-${ticket}`)).toHaveAttribute('data-status', status, { timeout });
}

/** Waits until Docker answers and the environment report says ready (after a restart it takes a moment). */
async function waitForEnvironment(page: Page) {
  await expect
    .poll(async () => page.evaluate(async () => (await window.bugDetective.refreshEnvironment()).ready), {
      timeout: 3 * 60_000,
      intervals: [2000],
    })
    .toBe(true);
}

const GIB = 1024 ** 3;
/** Memory in use of the containers whose name matches, in bytes, from `docker stats` ("1.2GiB / 3GiB"). */
function memoryInUse(nameFilter: string): number {
  const names = docker('ps', '--filter', `name=${nameFilter}`, '--format', '{{.Names}}')
    .trim()
    .split('\n')
    .filter(Boolean);
  let total = 0;
  for (const name of names) {
    let usage: string;
    try {
      usage = docker('stats', '--no-stream', '--format', '{{.MemUsage}}', name).trim().split('/')[0].trim();
    } catch {
      continue; // The container ended between ps and stats: a QA run finishing.
    }
    const match = /^([\d.]+)\s*([KMG]i?B|B)$/i.exec(usage);
    if (!match) continue;
    const unit = match[2].toUpperCase();
    total +=
      Number(match[1]) *
      (unit.startsWith('G') ? GIB : unit.startsWith('M') ? 1024 ** 2 : unit.startsWith('K') ? 1024 : 1);
  }
  return total;
}
/** The highest memory use seen for the workspace container and for the QA containers (I4: the 8 GB hypothesis as an assertion). */
const peaks = { workspace: 0, qa: 0 };
async function sampleWorkspaceMemory(samples = 5, intervalMs = 2000) {
  for (let i = 0; i < samples; i += 1) {
    peaks.workspace = Math.max(peaks.workspace, memoryInUse(CONTAINER));
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function submitQa(page: Page, ticket: number, expected: 'inProgress' | 'codeReview') {
  const started = Date.now();
  await waitForEnvironment(page);
  await dragCard(page, ticket, 'inQa');
  // The QA run must really start (a refused move bounces the card back at once).
  await expect(page.getByTestId(`card-${ticket}`)).toHaveAttribute('data-status', 'inQa');
  await page.waitForTimeout(3000);
  await expect(page.getByTestId(`card-${ticket}`)).toHaveAttribute('data-status', 'inQa');
  // While QA runs, sample the QA containers' memory.
  let running = true;
  const sampling = (async () => {
    while (running) {
      peaks.qa = Math.max(peaks.qa, memoryInUse('bugdetective-qa-'));
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  })();
  try {
    await cardStatus(page, ticket, expected);
  } finally {
    running = false;
    await sampling;
  }
  log(`ticket ${ticket}: QA → ${expected} in ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

test('the full game loop with real Docker and VS Code', async () => {
  await closeAttachedWindows();
  const userData = await mkdtemp(join(tmpdir(), 'João Silva full-loop-'));
  let { app, page } = await open(userData);
  try {
    // First-run checklist with the real prerequisite checks.
    await expect(page.getByTestId('checklist')).toBeVisible();
    for (const id of ['docker', 'wsl', 'vscode']) {
      await expect(page.getByTestId(`check-${id}`)).toHaveAttribute('data-status', 'ok', { timeout: 60_000 });
    }
    await expect(page.getByTestId('check-devcontainers')).not.toHaveAttribute('data-status', 'pending', {
      timeout: 60_000,
    });
    if ((await page.getByTestId('check-devcontainers').getAttribute('data-status')) !== 'ok') {
      await expect(page.getByTestId('start-playing')).toBeDisabled();
      log('checklist: Dev Containers missing, installing it from the checklist');
      await page.getByTestId('install-devcontainers').click();
      await expect(page.getByTestId('check-devcontainers')).toHaveAttribute('data-status', 'ok', {
        timeout: 5 * 60_000,
      });
    }
    log('checklist: all four prerequisites ok');
    await page.getByTestId('start-playing').click();
    await finishOnboarding(page);
    await installEnvironment(page);

    for (const { ticket, id, track } of TICKETS) {
      await page.getByTestId('nav-dashboard').click();
      await takeNextTicket(page, track);
      // The app switches to the board once the unlock (and its environment check) has finished.
      await expect(page.getByTestId('board')).toBeVisible({ timeout: 5 * 60_000 });
      await cardStatus(page, ticket, 'todo', 120_000);
      log(`ticket ${ticket}: unlocked`);
      await installEnvironment(page);
      expect(docker('exec', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'branch', '--show-current').trim()).toBe(
        `player/ticket-${ticket}`,
      );

      // Open in VS Code, attached to the workspace container. A window left attached to the container
      // from before the app's restart (it was stopped and started) is dead: opening the same folder
      // would only focus it and nothing would attach, so it is closed first.
      await closeAttachedWindows();
      await page.getByTestId('nav-board').click();
      await page.getByTestId(`card-${ticket}`).click();
      await page.getByTestId('open-vscode').click();
      await expect
        .poll(() => docker('exec', CONTAINER, 'sh', '-c', 'ps -eo args | grep -c "[v]scode-server" || true').trim(), {
          timeout: 5 * 60_000,
        })
        .not.toBe('0');
      log(`ticket ${ticket}: VS Code server running in the container`);

      if (ticket === 1) {
        // Open app in browser: the dev server on the published port, through the forwarder.
        // One button: "Start dev server" while the server is down, "Open app in browser" (with the published port) once it is up.
        await expect(page.getByTestId('start-dev-server').or(page.getByTestId('open-browser'))).toBeVisible();
        if (await page.getByTestId('start-dev-server').isVisible()) {
          await page.getByTestId('start-dev-server').click();
        }
        await expect(page.getByTestId('open-browser')).toContainText(':', { timeout: 120_000 });
        const port = Number(/:(\d+)/.exec((await page.getByTestId('open-browser').textContent()) ?? '')?.[1]);
        await expect
          .poll(async () => (await fetch(`http://127.0.0.1:${port}/`).catch(() => null))?.status ?? 0, {
            timeout: 120_000,
          })
          .toBe(200);
        const notes = (await (await fetch(`http://127.0.0.1:${port}/api/notes`)).json()) as unknown[];
        expect(notes.length).toBeGreaterThanOrEqual(3);
        log(`ticket 1: app answers on http://127.0.0.1:${port}/ (${notes.length} notes through the Vite proxy)`);
        // The audit service on its own published port, the one VITE_AUDIT_URL names, and allowing
        // the client's origin (CLIENT_ORIGIN): the declared ports reached the code. The ports are read
        // as the game reads them; the Dashboard shows them as rows (covered by ports.spec.ts).
        let declared: { name: string; port: number | null }[] = [];
        await expect
          .poll(
            async () => {
              declared = await page.evaluate(async () => {
                // The check that the Dashboard repeats: it reads the published ports with the services.
                await window.bugDetective.refreshEnvironment();
                return (await window.bugDetective.snapshot()).declaredPorts;
              });
              return declared.map((entry) => `${entry.name}:${entry.port !== null}`).join(',');
            },
            { timeout: 60_000, intervals: [2000] },
          )
          .toBe('client:true,api:true,audit:true');
        const auditPort = declared.find((entry) => entry.name === 'audit')!.port!;
        expect(declared.find((entry) => entry.name === 'client')!.port).toBe(port);
        const env = docker('exec', CONTAINER, 'printenv', 'VITE_AUDIT_URL', 'CLIENT_ORIGIN').trim().split('\n');
        expect(env).toEqual([`http://localhost:${auditPort}`, `http://localhost:${port}`]);
        const events = await fetch(`http://127.0.0.1:${auditPort}/events`, {
          headers: { Origin: `http://localhost:${port}` },
        });
        expect(events.headers.get('access-control-allow-origin')).toBe(`http://localhost:${port}`);
        expect(((await events.json()) as unknown[]).length).toBeGreaterThanOrEqual(3);
        log(`ticket 1: the audit service answers on its own port ${auditPort}, for the client's origin`);
        // VS Code attached and the dev server up: the workspace's heaviest moment.
        await sampleWorkspaceMemory();
        log(
          `ticket 1: workspace memory peak ${(peaks.workspace / GIB).toFixed(2)} GiB with VS Code and the dev server`,
        );
      }
      await page.getByTestId('close-panel').click();

      // The app may still be busy with the unlock's follow-up (the reset of the project's databases):
      // a move then only says "Please wait for the current task to finish".
      await expect
        .poll(async () => page.evaluate(async () => (await window.bugDetective.snapshot()).busy), {
          timeout: 5 * 60_000,
          intervals: [1000],
        })
        .toBeNull();
      await dragCard(page, ticket, 'inProgress');

      if (ticket === 1) {
        // Close the app during QA, then start it again.
        await dragCard(page, 1, 'inQa');
        await expect(page.getByTestId('card-1')).toHaveAttribute('data-status', 'inQa');
        await page.waitForTimeout(5000);
        // The app stops the workspace when it closes: a VS Code window still attached would lose its
        // connection and show its "reload" dialog, so it is closed first.
        await closeAttachedWindows();
        await app.close();
        log('ticket 1: app closed during QA');
        ({ app, page } = await open(userData));
        await cardStatus(page, 1, 'inProgress', 60_000);
        await waitForEnvironment(page);
        await page.getByTestId('card-1').click();
        await page.getByTestId('tab-qa').click();
        await expect(page.getByTestId('qa-comment').first()).toHaveAttribute('data-kind', 'interrupted');
        await page.getByTestId('tab-history').click();
        await expect(page.getByTestId('attempt')).toHaveCount(0);
        await expect
          .poll(() => docker('ps', '-a', '--filter', 'label=bugdetective.role=qa', '--format', '{{.Names}}').trim(), {
            timeout: 60_000,
          })
          .toBe('');
        await page.getByTestId('close-panel').click();
        log('ticket 1: restart recovered the interrupted QA run (no attempt counted, container removed)');
      }

      // QA on the buggy stage fails at Gate 2.
      await submitQa(page, ticket, 'inProgress');
      await page.getByTestId(`card-${ticket}`).click();
      await page.getByTestId('tab-qa').click();
      await expect(page.getByTestId('qa-comment').first()).toHaveAttribute('data-kind', 'gate2Failed');
      await expect(page.getByTestId('qa-comment').first().getByTestId('qa-failing-test').first()).toBeVisible();

      // Hints, then the solution.
      await page.getByTestId('tab-senior').click();
      for (let hint = 1; hint <= 3; hint += 1) {
        await page.getByTestId('ask-hint').click();
        await expect(page.getByTestId('chat-hint')).toHaveCount(hint);
      }
      await page.getByTestId('reveal-solution').click();
      await expect(page.getByTestId('solution-diff')).toBeVisible();
      await page.getByTestId('close-panel').click();
      log(`ticket ${ticket}: 3 hints and the solution revealed`);

      // The player applies the fix in the workspace.
      const patch = await readFile(join(smokedeskQa, 'tickets', id, 'reference.patch'));
      execFileSync(DOCKER, ['exec', '-i', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'apply', '-'], {
        input: patch,
      });

      await submitQa(page, ticket, 'codeReview');
      await page.getByTestId(`card-${ticket}`).click();
      await page.getByTestId('open-review').click();
      await expect(page.getByTestId('review-markdown')).toBeVisible();
      // The fix applied above is the reference patch itself: the review says so and shows the
      // player's changes against the original code; the separate reference section is left out.
      await expect(page.getByTestId('identical-message')).toContainText('identical to the reference');
      await expect(page.getByTestId('review-comparison')).toContainText(
        track === 'front' ? 'client/src' : 'server/src',
      );
      await expect(page.getByTestId('review-reference')).toHaveCount(0);
      await page.getByTestId('accept-review').click();
      await cardStatus(page, ticket, 'done');
      log(`ticket ${ticket}: review accepted, Done`);

      if (track === 'front') {
        await page.getByTestId('nav-dashboard').click();
        await expect(page.getByTestId('inbox-message').first()).toHaveAttribute('data-kind', 'completion');
        // The front track is complete (the project's completion e-mail); the back track is still offered.
        await expect(page.getByTestId('assignment-card')).toHaveAttribute('data-state', 'queued');
        await page.getByTestId('next-assignment').click();
        // A finished track stays in the menu, disabled, with its progress; the other one can be chosen.
        await expect(page.getByTestId('next-assignment-front')).toBeDisabled();
        await expect(page.getByTestId('next-assignment-front')).toContainText('1');
        await expect(page.getByTestId('next-assignment-back')).toBeEnabled();
        await page.keyboard.press('Escape');
        log('front track done: completion message received, back track still offered');
      }
    }

    await page.getByTestId('nav-dashboard').click();
    await expect(page.getByTestId('inbox-message').first()).toHaveAttribute('data-kind', 'trackCompletion');
    await expect(page.getByTestId('assignment-card')).toHaveAttribute('data-state', 'allDone');
    log('both tracks done: the track completion message received');

    // Export, delete the volume, restore.
    const save = join(userData, 'export test.bdsave');
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: file })) as never;
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as never;
    }, save);
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-tab-backup').click();
    await page.getByTestId('export-progress').click();
    await expect(page.getByTestId('toast-info').filter({ hasText: 'Progress saved' })).toBeVisible({
      timeout: 120_000,
    });
    // I4: the workspace (with VS Code attached and the dev server) plus a QA run stay well inside the
    // limits, and together under 4 GiB, so an 8 GB computer plays with room to spare.
    log(`memory peaks: workspace ${(peaks.workspace / GIB).toFixed(2)} GiB, QA ${(peaks.qa / GIB).toFixed(2)} GiB`);
    expect(peaks.workspace).toBeGreaterThan(0);
    expect(peaks.qa).toBeGreaterThan(0);
    expect(peaks.workspace).toBeLessThan(3 * GIB * 0.9);
    expect(peaks.qa).toBeLessThan(2 * GIB * 0.9);
    expect(peaks.workspace + peaks.qa).toBeLessThan(4 * GIB);

    const head = docker('exec', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'rev-parse', 'HEAD').trim();
    // The container goes away: a VS Code window still attached would lose its connection.
    await closeAttachedWindows();
    docker('rm', '--force', CONTAINER);
    docker('volume', 'rm', 'bugdetective-workspace');
    log('exported, then deleted the workspace container and volume');

    await page.getByTestId('restore-progress').click();
    await expect(page.getByTestId('restore-warning')).toBeVisible();
    await page.getByTestId('confirm-restore').click();
    await expect(page.getByTestId('toast-info').filter({ hasText: 'Progress restored' })).toBeVisible({
      timeout: 5 * 60_000,
    });
    expect(docker('exec', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'rev-parse', 'HEAD').trim()).toBe(head);
    expect(docker('exec', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'branch', '--list', 'player/*')).toMatch(
      /player\/ticket-1[\s\S]*player\/ticket-2/,
    );
    await page.getByTestId('nav-board').click();
    for (const { ticket } of TICKETS) {
      await expect(page.getByTestId(`card-${ticket}`)).toHaveAttribute('data-status', 'done');
    }
    await installEnvironment(page);
    // The project's two databases, each ready on its own service.
    await page.getByTestId('nav-dashboard').click();
    for (const service of ['notes-db', 'audit-db']) {
      await expect(page.getByTestId(`env-service-${service}`)).toHaveAttribute('data-tone', 'ok', { timeout: 120_000 });
    }
    log('restored: repository, branches, board state and both services are back');
    await closeAttachedWindows();
    await app.close();
  } finally {
    // A failure anywhere must not leave a VS Code window attached when closing the app stops the
    // workspace: it would show VS Code's "connection lost" dialog. The windows are closed first.
    await closeAttachedWindows().catch((error: Error) => log(error.message));
    await app.close().catch(() => {});
  }
});
