import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { describe, test } from 'node:test';
import { assertPortsFree } from '../apps/web/e2e/ports.ts';

function listen(t, host, port = 0) {
  return new Promise((done, fail) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', fail);
    server.listen(port, host, () => {
      t.after(() => new Promise((closed) => server.close(closed)));
      done(server.address().port);
    });
  });
}

/** A port that was free a moment ago. */
async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

describe('assertPortsFree', { timeout: 28_000 }, () => {
  test('passes when nothing answers', async () => {
    await assertPortsFree([await freePort()]);
  });

  for (const host of ['127.0.0.1', '::1']) {
    test(`names the port and owner of a server on ${host}`, async (t) => {
      const port = await listen(t, host);
      const free = await freePort();
      await assert.rejects(assertPortsFree([free, port]), (error) => {
        assert.match(error.message, new RegExp(`Port ${port} is already in use`));
        assert.match(error.message, /another folder's code/);
        if (process.platform === 'win32') {
          assert.match(error.message, new RegExp(`by pid ${process.pid}\\.`));
        }
        return true;
      });
    });
  }
});
