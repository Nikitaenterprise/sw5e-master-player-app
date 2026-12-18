// How a test waits (F-204): for the thing itself, never for a number of milliseconds.
//
// "Wait 300 ms, the server will have answered by then" is true on a quiet machine and
// false on a busy one: such a test fails for no reason, gets run again, passes, and people
// learn that red means nothing. Two ways to wait cover every test here:
//
//   await settled()          every message sent so far has been handled, and whatever the
//                            server said in reply has arrived at every open screen
//   await until(() => ...)   something becomes true
//
// `settled` works because the server handles a message to the end before it reads the next
// (apps/server/src/messages) and a socket delivers in order. So a ping sent after a message
// is answered after it. It needs the sockets made by this file's WebSocket.
import { expect } from 'vitest';
import Socket from 'ws';

const open = new Set<Socket>();

/** The `ws` socket, remembered while it is alive so that `settled` can ask all of them. */
export class WebSocket extends Socket {
  constructor(address: string, options: Socket.ClientOptions = {}) {
    super(address, options);
    open.add(this);
    this.once('close', () => open.delete(this));
  }
}

/** Under the limit of one test (vitest.config.ts): what did not come is named by the test itself. */
const PATIENCE = 30_000;

function answered(socket: Socket): Promise<void> {
  return new Promise((done, fail) => {
    const clock = setTimeout(() => fail(new Error('сервер не відповів на ping за 30 с')), PATIENCE);
    const finish = (): void => {
      clearTimeout(clock);
      socket.off('pong', finish);
      socket.off('close', finish);
      done();
    };
    socket.on('pong', finish);
    socket.on('close', finish);
    socket.ping();
  });
}

export async function settled(): Promise<void> {
  const alive = (): Socket[] => [...open].filter((s) => s.readyState === Socket.OPEN);
  if (alive().length === 0) throw new Error('settled() нема кого питати: візьми WebSocket із tests/support/wait.ts або чекай через until()');
  // The first round: everything these sockets sent has been handled. The second: what that
  // made the server send to the others has reached them.
  for (let round = 0; round < 2; round += 1) {
    await Promise.all(alive().map(answered));
  }
}

export async function until(check: () => boolean, what = `умова не настала вчасно: ${check.toString()}`): Promise<void> {
  const end = Date.now() + PATIENCE;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), what).toBe(true);
}
