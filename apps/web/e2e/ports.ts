/**
 * Stops an e2e run before it starts when a port is taken. Worktrees of this repo use the same
 * ports, so a server already listening may be another folder's code, and testing it would pass
 * or fail for a branch that was never run.
 */
import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';

function answers(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(1_000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/** The listening process, from netstat. The state column is translated, so match on `:0` peers. */
function listener(port: number): string | null {
  if (process.platform !== 'win32') return null;
  try {
    for (const line of execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split(/\r?\n/)) {
      const [protocol, local, foreign, , pid] = line.trim().split(/\s+/);
      if (protocol === 'TCP' && local?.endsWith(`:${port}`) && foreign?.endsWith(':0')) {
        return pid ?? null;
      }
    }
  } catch {
    // The pid only helps the message; the port is known to be taken either way.
  }
  return null;
}

export async function assertPortsFree(ports: number[]): Promise<void> {
  for (const port of ports) {
    const found = await Promise.all([answers(port, '127.0.0.1'), answers(port, '::1')]);
    if (!found.includes(true)) continue;
    const pid = listener(port);
    throw new Error(
      `Port ${port} is already in use${pid ? ` by pid ${pid}` : ''}. ` +
        "That server may be another folder's code, so these tests will not reuse it. " +
        'Wait for that run to finish, or stop that server' +
        `${pid ? ` (taskkill /PID ${pid} /T /F)` : ''}, then run again.`,
    );
  }
}
