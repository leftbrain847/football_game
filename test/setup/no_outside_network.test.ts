import { spawnSync } from 'node:child_process';
import dns, { lookup as namedLookup, resolve4 as namedResolve4, Resolver as NamedResolver } from 'node:dns';
import * as dnsNamespace from 'node:dns';
import { lookup as promisesLookup, resolve4 as promisesResolve4 } from 'node:dns/promises';
import { get as httpsGet } from 'node:https';
import { connect as tlsConnect } from 'node:tls';
import http from 'node:http';
import net from 'node:net';
import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';

// Proves the guard in test/setup/no_outside_network.ts. Each refusal is checked and then cleared from the record, so
// this file itself passes; a refusal that is not checked here fails the file in afterAll.
type Refusals = { attempts: string[] };
const guard = (): Refusals => (globalThis as unknown as { __noOutsideNetwork: Refusals }).__noOutsideNetwork;
/** The refusals recorded so far; clears them. */
const takeRefusals = (): string[] => guard().attempts.splice(0);

describe('no outside network in tests', () => {
  it('a fetch to an outside host is refused, named, and recorded', async () => {
    await expect(fetch('https://accounts.google.com/')).rejects.toThrow(/accounts\.google\.com/);
    expect(takeRefusals()).toEqual(['fetch accounts.google.com']);
  });

  it('a WebSocket to an outside host is refused, named, and recorded', () => {
    expect(() => new WebSocket('wss://example.org/x')).toThrow(/example\.org/);
    expect(takeRefusals()).toEqual(['WebSocket example.org']);
  });

  it('a plain http request to an outside host is refused, named, and recorded', async () => {
    await expect(new Promise((resolve, reject) => {
      try { http.get('http://example.org/', resolve).on('error', reject); } catch (e) { reject(e); }
    })).rejects.toThrow(/example\.org/);
    expect(takeRefusals()).toEqual(['socket example.org:80']);
  });

  it('a raw socket to an outside host is refused, named, and recorded', () => {
    expect(() => net.connect({ host: '93.184.216.34', port: 443 })).toThrow(/93\.184\.216\.34/);
    expect(takeRefusals()).toEqual(['socket 93.184.216.34:443']);
  });

  it('dns: every lookup form refuses an outside name, and records it', async () => {
    const d = dns as unknown as {
      lookup: (h: string, cb: () => void) => void;
      resolve4: (h: string, cb: () => void) => void;
      promises: { lookup: (h: string) => Promise<unknown>; resolveTxt: (h: string) => Promise<unknown> };
      Resolver: new () => { resolve: (h: string, cb: () => void) => void };
    };
    expect(() => d.lookup('example.org', () => undefined)).toThrow(/example\.org/);
    expect(() => d.resolve4('example.org', () => undefined)).toThrow(/example\.org/);
    await expect(d.promises.lookup('example.org')).rejects.toThrow(/example\.org/);
    await expect(d.promises.resolveTxt('example.org')).rejects.toThrow(/example\.org/);
    expect(() => new d.Resolver().resolve('example.org', () => undefined)).toThrow(/example\.org/);
    expect(takeRefusals()).toEqual([
      'dns.lookup example.org',
      'dns.resolve4 example.org',
      'dns.promises.lookup example.org',
      'dns.promises.resolveTxt example.org',
      'dns.Resolver.resolve example.org',
    ]);
  });

  it('dns named, namespace and node:dns/promises imports are guarded too', async () => {
    const ns = dnsNamespace as unknown as { lookup: (h: string, cb: () => void) => void; resolve4: (h: string, cb: () => void) => void };
    expect(() => namedLookup('example.org', () => undefined)).toThrow(/example\.org/);
    expect(() => namedResolve4('example.org', () => undefined)).toThrow(/example\.org/);
    expect(() => ns.lookup('example.org', () => undefined)).toThrow(/example\.org/);
    expect(() => ns.resolve4('example.org', () => undefined)).toThrow(/example\.org/);
    await expect(promisesLookup('example.org')).rejects.toThrow(/example\.org/);
    await expect(promisesResolve4('example.org')).rejects.toThrow(/example\.org/);
    expect(takeRefusals()).toEqual([
      'dns.lookup example.org',
      'dns.resolve4 example.org',
      'dns.lookup example.org',
      'dns.resolve4 example.org',
      'dns.promises.lookup example.org',
      'dns.promises.resolve4 example.org',
    ]);
  });

  it('named https and tls imports are guarded (they connect through the patched socket)', () => {
    expect(() => httpsGet('https://example.org/', () => undefined).on('error', () => undefined)).toThrow(/example\.org/);
    expect(() => tlsConnect({ host: 'example.org', port: 443 }).on('error', () => undefined)).toThrow(/example\.org/);
    expect(takeRefusals()).toEqual(['socket example.org:443', 'socket example.org:443']);
  });

  it('resolve4 of a loopback name is answered locally: no resolver query is sent', async () => {
    // The resolver points at a closed loopback port: a real query would fail with ECONNREFUSED or time out.
    const r = new NamedResolver();
    r.setServers(['127.0.0.1:1']);
    const viaResolver = await new Promise((resolve, reject) => {
      r.resolve4('localhost', (err: unknown, addrs: unknown) => (err ? reject(err) : resolve(addrs)));
    });
    expect(viaResolver).toEqual(['127.0.0.1']);
    expect(await promisesResolve4('localhost')).toEqual(['127.0.0.1']);
    const viaNamed = await new Promise((resolve, reject) => {
      namedResolve4('localhost', (err: unknown, addrs: unknown) => (err ? reject(err) : resolve(addrs)));
    });
    expect(viaNamed).toEqual(['127.0.0.1']);
    expect(takeRefusals()).toEqual([]);
  });

  it('loopback in every spelling is allowed: no refusal and no record', async () => {
    for (const host of ['::1', '0:0:0:0:0:0:0:1', '::ffff:127.0.0.1']) {
      const s = net.connect({ host, port: 9 });
      s.on('error', () => undefined); // nothing listens on port 9; only the refusal matters here
      s.destroy();
    }
    expect(takeRefusals()).toEqual([]);
  });

  it('a test that swallows a refusal still fails the file (run in a child vitest on a fixture)', () => {
    const vitest = new URL('../../node_modules/vitest/vitest.mjs', import.meta.url).pathname;
    const config = new URL('./fixtures/vitest.config.mts', import.meta.url).pathname;
    const run = spawnSync(process.execPath, [vitest, 'run', '--config', config], { encoding: 'utf8', timeout: 120_000 });
    const out = `${run.stdout}${run.stderr}`;
    expect(run.status).not.toBe(0);
    expect(out).toMatch(/outside host|reached outside/);
    expect(out).toMatch(/example\.org/);
  }, 150_000);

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
    expect(takeRefusals()).toEqual([]);
  });
});
