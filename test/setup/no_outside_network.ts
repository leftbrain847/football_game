/**
 * Tests reach loopback only. Loaded before every test file (vite.config.ts and vitest.tune.config.ts list it in
 * `setupFiles`).
 *
 * Guarded, for any host other than loopback:
 * - fetch and the WebSocket constructor: refused before any request is made;
 * - every TCP socket (net.connect, and so http, https and tls): refused before the socket connects;
 * - dns: lookup, resolve*, reverse and lookupService, in the callback, dns.promises and dns.Resolver forms, and
 *   whether the test reaches them through the default object, a named import (`import { lookup } from 'node:dns'`), a
 *   namespace import (`import * as dns from 'node:dns'`) or node:dns/promises. The name is checked before the resolver
 *   is called. A resolve* or reverse call for a loopback name or address is answered here, without a query (a resolver
 *   query always goes to the configured DNS server, which is not loopback): localhost -> 127.0.0.1 / ::1, a loopback
 *   address -> localhost, any other record type -> ENODATA.
 * Named imports of node:net, node:http, node:https and node:tls need nothing extra: they all connect through
 * net.Socket.prototype.connect, which is patched on the prototype (the proof test covers named http, https and tls).
 * Each refusal throws (or rejects, for promise forms) naming the host, AND is recorded. After each test file, afterAll
 * fails the file if anything was recorded, so a test that catches the error still fails. A proof test that expects a
 * refusal clears the record after checking it.
 * Loopback: localhost, *.localhost, 127.x.x.x, ::1 in any spelling, ::ffff:127.x.x.x.
 * Known gaps, none used by any test today:
 * - not guarded: dgram (UDP), child processes (child_process, which do not load this file) and worker threads (each has
 *   its own copy of the builtins and globals);
 * - refused although local: 0.0.0.0 and :: (the "any" addresses) are not treated as loopback.
 */
import { afterAll } from 'vitest';
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
import net, { type Socket } from 'node:net';

type Refusals = { attempts: string[] };
// A fresh record for every test file (this file is evaluated once per file).
const state: Refusals = { attempts: [] };
(globalThis as unknown as { __noOutsideNetwork: Refusals }).__noOutsideNetwork = state;

const isLoopback = (host: string): boolean => {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (net.isIPv4(h)) return h.startsWith('127.');
  if (net.isIPv6(h)) return h === '::1' || /^(0+:){7}0*1$/.test(h) || /^::ffff:(127\.|7f[0-9a-f]{2}:)/i.test(h);
  return false;
};

/** Records the refusal and returns the error to throw (or reject with). */
const refusal = (where: string): Error => {
  state.attempts.push(where);
  return new Error(`test tried to reach an outside host: ${where} (tests may reach loopback only; see test/setup/no_outside_network.ts)`);
};
const refuse = (where: string): never => {
  throw refusal(where);
};

/** Refuses a call whose first argument is a non-loopback name or address; the callback forms throw, promise forms reject. */
type AnyFn = (this: unknown, ...args: unknown[]) => unknown;
const guardFirst = (real: AnyFn, what: string, asPromise: boolean): AnyFn =>
  function (this: unknown, ...args: unknown[]) {
    const host = args[0];
    if (typeof host === 'string' && !isLoopback(host)) {
      const err = refusal(`${what} ${host}`);
      if (asPromise) return Promise.reject(err);
      throw err;
    }
    return real.apply(this, args);
  };

const patch = (target: object, names: readonly string[], what: string, asPromise: boolean): void => {
  const obj = target as Record<string, unknown>;
  for (const name of names) {
    const real = obj[name];
    if (typeof real === 'function') obj[name] = guardFirst(real as AnyFn, `${what}.${name}`, asPromise);
  }
};

// fetch: a relative URL stays local; a data: or blob: URL does not leave the process.
// A refused fetch rejects (as a network error would), so `await fetch(...)` in a test fails with the host named.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const raw = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
  const u = new URL(raw, 'http://localhost/');
  if ((u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:') && !isLoopback(u.hostname)) refuse(`fetch ${u.host}`);
  return realFetch(input, init);
}) as typeof fetch;

// WebSocket: the constructor is refused before undici opens anything. undici's own error does not name the host, so
// the guard supplies the name.
const RealWebSocket = globalThis.WebSocket;
if (typeof RealWebSocket === 'function') {
  globalThis.WebSocket = class GuardedWebSocket extends RealWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      const u = new URL(String(url));
      if (!isLoopback(u.hostname)) refuse(`WebSocket ${u.host}`);
      super(url, protocols);
    }
  } as unknown as typeof WebSocket;
}

// Every TCP socket (net.connect, http, https, tls all end here): check the host before connecting.
// Node hands connect its normalized arguments as one array: [options, callback]; or the plain (port, host) form.
const realConnect = net.Socket.prototype.connect as (...a: unknown[]) => Socket;
net.Socket.prototype.connect = function (this: Socket, ...args: unknown[]) {
  const top: unknown[] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  const first = top[0];
  if (typeof first === 'string') return realConnect.apply(this, args); // a unix socket path: local
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: string; port?: number; path?: string };
    if (o.path) return realConnect.apply(this, args); // a unix socket path: local
    if (!isLoopback(o.host ?? 'localhost')) refuse(`socket ${o.host}:${o.port}`);
  } else {
    const host = typeof top[1] === 'string' ? top[1] : 'localhost';
    if (!isLoopback(host)) refuse(`socket ${host}:${String(first)}`);
  }
  return realConnect.apply(this, args);
} as typeof realConnect;

// dns, in every form a test could use: callback functions, dns.promises, and Resolver instances (their methods are
// on the prototype, so patching the prototype covers every instance).
const RESOLVE = [
  'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCname', 'resolveCaa', 'resolveMx', 'resolveNaptr', 'resolveNs',
  'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse',
] as const;

/** The local answer to a resolver query for a loopback name or address, so no query is sent. */
const localAnswer = (name: string, args: unknown[]): { ok: true; value: unknown } | { ok: false; err: Error } => {
  const rrtype = name === 'resolve' && typeof args[1] === 'string' ? args[1].toUpperCase() : name === 'resolve' ? 'A' : name;
  const ttl = args.some((a) => typeof a === 'object' && a !== null && (a as { ttl?: unknown }).ttl === true);
  const addrs = (a: string): unknown[] => [ttl ? { address: a, ttl: 0 } : a];
  if (rrtype === 'A' || rrtype === 'resolve4') return { ok: true, value: addrs('127.0.0.1') };
  if (rrtype === 'AAAA' || rrtype === 'resolve6') return { ok: true, value: addrs('::1') };
  if (rrtype === 'reverse') return { ok: true, value: ['localhost'] };
  const err = Object.assign(new Error(`${name} ENODATA ${String(args[0])} (answered locally by test/setup/no_outside_network.ts)`), {
    code: 'ENODATA', hostname: args[0],
  });
  return { ok: false, err };
};

/** A resolver method: outside names are refused; loopback names are answered locally; nothing reaches the resolver. */
const guardResolver = (real: AnyFn, name: string, what: string, asPromise: boolean): AnyFn => {
  const refused = guardFirst(real, what, asPromise);
  return function (this: unknown, ...args: unknown[]) {
    const host = args[0];
    if (typeof host !== 'string' || !isLoopback(host)) return refused.apply(this, args);
    const answer = localAnswer(name, args);
    if (asPromise) return answer.ok ? Promise.resolve(answer.value) : Promise.reject(answer.err);
    const cb = args[args.length - 1];
    if (typeof cb !== 'function') return real.apply(this, args); // no callback: let Node throw its own argument error
    queueMicrotask(() => (answer.ok ? cb(null, answer.value) : cb(answer.err)));
    return undefined;
  };
};

const patchDns = (target: object, what: string, asPromise: boolean, withLookup: boolean): void => {
  const obj = target as Record<string, unknown>;
  if (withLookup) patch(obj, ['lookup', 'lookupService'], what, asPromise);
  for (const name of RESOLVE) {
    const real = obj[name];
    if (typeof real === 'function') obj[name] = guardResolver(real as AnyFn, name, `${what}.${name}`, asPromise);
  }
};

const dnsObj = dns as unknown as { promises: object; Resolver: { prototype: object } };
patchDns(dns, 'dns', false, true);
patchDns(dnsObj.promises, 'dns.promises', true, true);
patchDns(dnsObj.Resolver.prototype, 'dns.Resolver', false, false);
patchDns((dnsObj.promises as { Resolver: { prototype: object } }).Resolver.prototype, 'dns.promises.Resolver', true, false);
// ESM named and namespace imports of a builtin (`import { lookup } from 'node:dns'`, `import * as dns from ...`) are
// bindings copied from the default object when the builtin was first imported, and this file imported node:dns above,
// before patching. Without this call they keep the real functions and bypass the guard. It copies the patched
// functions into every builtin's ESM exports, including node:dns/promises.
syncBuiltinESMExports();

// A refusal that the test did not expect (a swallowed catch) still fails the file: the record is checked after it runs.
afterAll(() => {
  if (state.attempts.length) {
    throw new Error(`test file reached outside host(s), refused by the guard: ${state.attempts.join(', ')}`);
  }
});
