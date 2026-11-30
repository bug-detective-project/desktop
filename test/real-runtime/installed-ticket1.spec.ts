/**
 * Runs ticket 1 end to end with the installed app (NSIS build) and a clean data folder:
 *
 *   pnpm run dist:win:test (the test build: an installed app has fuses Playwright cannot drive, and
 *   ignores BUGDETECTIVE_USER_DATA)
 *   dist\Bug-Detective-Setup-<version>.exe /S
 *   set BUGDETECTIVE_INSTALLED_EXE=%LOCALAPPDATA%\Programs\Bug Detective\Bug Detective.exe
 *   pnpm run test:real-runtime installed-ticket1
 *
 * dist\win-unpacked\Bug Detective.exe is the same payload and plays the same way, with no install:
 * the installer would replace an installed copy.
 *
 * No GitHub release is published yet, so the clean profile's content-source.json points at the
 * local SupportDesk copy.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { closeAttachedWindows, finishOnboarding } from './onboarding.ts';
import { workspaceDir } from '../../src/main/services/workspace.ts';
import { takeNextTicket } from '../e2e/fixtures.ts';

const root = resolve(import.meta.dirname, '..', '..');
// The SupportDesk qa folder: a worktree of its qa branch, next to the ../supportdesk clone.
const supportdeskQa = resolve(root, '..', 'supportdesk-qa');
const DOCKER =
  process.platform === 'win32' ? 'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe' : 'docker';
const CONTAINER = 'bugdetective-workspace';
const WORKSPACE = workspaceDir('supportdesk');
const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

test('the installed app plays ticket 1 end to end on a clean profile', async () => {
  const executablePath = process.env.BUGDETECTIVE_INSTALLED_EXE;
  test.skip(!executablePath, 'Set BUGDETECTIVE_INSTALLED_EXE');
  const userData = await mkdtemp(join(tmpdir(), 'João Silva installed-'));
  await writeFile(join(userData, 'content-source.json'), JSON.stringify({ kind: 'local', qaDir: supportdeskQa }));
  // Start from no workspace at all, like a new player.
  const leftovers = execFileSync(DOCKER, ['ps', '-aq', '--filter', 'label=bugdetective.role=qa'], { encoding: 'utf8' })
    .split(/\s+/)
    .filter(Boolean);
  for (const id of leftovers) execFileSync(DOCKER, ['rm', '--force', id], { stdio: 'ignore' });
  // A VS Code window still attached to the old container would lose its connection.
  await closeAttachedWindows();
  execFileSync(DOCKER, ['rm', '--force', CONTAINER], { stdio: 'ignore' });
  execFileSync(DOCKER, ['volume', 'rm', '--force', 'bugdetective-workspace'], { stdio: 'ignore' });

  const app = await electron.launch({
    executablePath: executablePath!,
    env: { ...process.env, BUGDETECTIVE_USER_DATA: userData },
  });
  try {
    const page = await app.firstWindow();
    const versions = await app.evaluate(({ app: electronApp }) => ({
      packaged: electronApp.isPackaged,
      path: electronApp.getAppPath(),
    }));
    expect(versions.packaged).toBe(true);
    log(`installed app: ${versions.path}`);

    for (const id of ['docker', 'wsl', 'vscode', 'devcontainers']) {
      await expect(page.getByTestId(`check-${id}`)).toHaveAttribute('data-status', 'ok', { timeout: 60_000 });
    }
    await page.getByTestId('start-playing').click();
    await finishOnboarding(page);

    const install = async () => {
      await page.getByTestId('nav-dashboard').click();
      const report = await page.evaluate(() => window.bugDetective.refreshEnvironment());
      if (!report.ready) {
        await expect(page.getByTestId('environment-panel')).toBeVisible();
        await page.getByTestId('install-environment').click();
        const modal = page.getByTestId('install-modal');
        await expect(modal.getByTestId('install-modal-close')).toBeVisible({ timeout: 30 * 60_000 });
        await expect(modal.getByTestId('install-modal-error')).toHaveCount(0);
        await modal.getByTestId('install-modal-close').click();
        await expect(page.getByTestId('environment-panel')).toHaveCount(0);
      }
    };
    await install();
    await takeNextTicket(page, 'front');
    await expect(page.getByTestId('board')).toBeVisible({ timeout: 5 * 60_000 });
    await expect(page.getByTestId('card-1')).toHaveAttribute('data-status', 'todo', { timeout: 120_000 });
    await install();
    log('ticket 1 unlocked, environment ready');

    await page.getByTestId('nav-board').click();
    const card = page.getByTestId('card-1');
    await card.dragTo(page.getByTestId('column-inProgress'));
    await expect(card).toHaveAttribute('data-status', 'inProgress');
    await card.dragTo(page.getByTestId('column-inQa'));
    await expect(card.or(page.getByTestId('toast-error'))).toBeVisible();
    await page.waitForTimeout(15_000);
    if ((await card.getAttribute('data-status')) !== 'inQa') {
      log(
        `move refused: ${await page.getByTestId('toast-error').allTextContents()} / ${await page.getByTestId('toast-info').allTextContents()}`,
      );
    }
    await expect(card).toHaveAttribute('data-status', 'inQa');
    await expect(card).toHaveAttribute('data-status', 'inProgress', { timeout: 10 * 60_000 });
    await card.click();
    await page.getByTestId('tab-qa').click();
    await expect(page.getByTestId('qa-comment').first()).toHaveAttribute('data-kind', 'gate2Failed');
    await page.getByTestId('close-panel').click();
    log('QA on the buggy stage: Gate 2 failed');

    const patch = await readFile(join(supportdeskQa, 'tickets', 'front-1', 'reference.patch'));
    execFileSync(DOCKER, ['exec', '-i', '-u', 'node', '-w', WORKSPACE, CONTAINER, 'git', 'apply', '-'], {
      input: patch,
    });
    await card.dragTo(page.getByTestId('column-inQa'));
    await expect(card).toHaveAttribute('data-status', 'inQa');
    await expect(card).toHaveAttribute('data-status', 'codeReview', { timeout: 10 * 60_000 });
    await card.click();
    await page.getByTestId('open-review').click();
    await page.getByTestId('accept-review').click();
    await expect(card).toHaveAttribute('data-status', 'done');
    log('QA passed, review accepted, ticket 1 Done');
    await closeAttachedWindows();
    await app.close();
  } finally {
    // A failure anywhere must not leave a VS Code window attached when closing the app stops the
    // workspace: it would show VS Code's "connection lost" dialog. The windows are closed first.
    await closeAttachedWindows().catch((error: Error) => log(error.message));
    await app.close().catch(() => {});
  }
});
