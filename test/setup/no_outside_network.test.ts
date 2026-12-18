import http, { createServer } from 'node:http';
import net from 'node:net';
import { describe, expect, it } from 'vitest';

// Proves the guard in test/setup/no_outside_network.ts: each attempt to reach an outside host must fail, naming the host,
// and nothing leaves the machine (the guard throws before any DNS lookup or socket).
describe('no outside network in tests', () => {
  it('a fetch to an outside host is refused, and the error names the host', async () => {
    await expect(fetch('https://accounts.google.com/')).rejects.toThrow(/accounts\.google\.com/);
  });

  it('a WebSocket to an outside host is refused', async () => {
    await expect(new Promise((resolve, reject) => {
      try { const ws = new WebSocket('wss://example.org/x'); ws.onerror = reject; ws.onopen = resolve; } catch (e) { reject(e); }
    })).rejects.toBeDefined();
  });

  it('a plain http request to an outside host is refused before a socket opens', async () => {
    await expect(new Promise((resolve, reject) => {
      try { http.get('http://example.org/', resolve).on('error', reject); } catch (e) { reject(e); }
    })).rejects.toThrow(/example\.org/);
  });

  it('a raw socket to an outside host is refused', () => {
    expect(() => net.connect({ host: '93.184.216.34', port: 443 })).toThrow(/93\.184\.216\.34/);
  });

  it('loopback still works: a test can talk to its own local server', async () => {
    const server = createServer((_req, res) => res.end('ok'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const { port } = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`);
      expect(await res.text()).toBe('ok');
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
