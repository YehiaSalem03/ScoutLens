/** Start-up of the command line entry points. */
import { pathToFileURL } from 'node:url';

/** True when the module at `moduleUrl` is the script Node was started with. */
export function isEntryPoint(moduleUrl: string): boolean {
  const entry = process.argv[1];
  return !!entry && moduleUrl === pathToFileURL(entry).href;
}

export function logError(err: unknown): void {
  console.error(err instanceof Error ? err.message : err);
}

/** Sets the exit code from `run`. Not `process.exit`: exiting while DuckDB closes can crash on Windows. */
export function exitWhenDone(run: Promise<number | void>): void {
  run.then(
    (code) => {
      if (code !== undefined) process.exitCode = code;
    },
    (err: unknown) => {
      logError(err);
      process.exitCode = 1;
    },
  );
}
