import { describe, expect, it } from 'vitest';
import { StreamRegistry } from './stream-registry';

describe('StreamRegistry', () => {
  it('caps streams per IP and kind, and frees a slot on release (idempotently)', () => {
    const registry = new StreamRegistry();
    const a = registry.acquire('replay', '1.1.1.1', 2);
    const b = registry.acquire('replay', '1.1.1.1', 2);
    expect(a && b).toBeTruthy();
    expect(registry.acquire('replay', '1.1.1.1', 2)).toBeUndefined();
    // Other IPs and other kinds have their own allowance.
    expect(registry.acquire('replay', '2.2.2.2', 2)).toBeDefined();
    expect(registry.acquire('investigate', '1.1.1.1', 2)).toBeDefined();
    expect(registry.count('replay', '1.1.1.1')).toBe(2);

    a?.release();
    a?.release();
    expect(registry.count('replay', '1.1.1.1')).toBe(1);
    expect(registry.acquire('replay', '1.1.1.1', 2)).toBeDefined();
  });

  it('tells every open stream to close on shutdown', () => {
    const registry = new StreamRegistry();
    const lease = registry.acquire('replay', 'x', 4);
    let closed = 0;
    lease?.closed$.subscribe(() => closed++);
    registry.beforeApplicationShutdown();
    expect(closed).toBe(1);
  });
});
