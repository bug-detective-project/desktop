/** The last line of a text that says something. */
export const lastLine = (text: string): string => lines(text).at(-1) ?? '';

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * Why a service stopped, read from the end of its log: the last line, unless one of the lines
 * before it names an argument the project declared. A server does not always end on the line
 * that says what it refused (Redis 8 names the argument one line before its last).
 *
 * An argument counts by its name, what comes after the dashes and before `=`, and only when that
 * has four characters or more: `-c` must not pick a line by chance.
 */
export function stoppedReason(log: string, args: readonly string[] = []): string {
  const said = lines(log);
  const names = args.map((arg) => arg.replace(/^-+/, '').split('=')[0]!).filter((name) => name.length >= 4);
  return said.findLast((line) => names.some((name) => line.includes(name))) ?? said.at(-1) ?? '';
}
