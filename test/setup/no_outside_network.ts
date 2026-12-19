/**
 * Tests reach loopback only. Loaded before every test file (vite.config.ts and vitest.tune.config.ts list it in
 * `setupFiles`).
 *
 * Guarded, for any host other than loopback:
 * - fetch and the WebSocket constructor: refused before any request is made;
 * - TCP sockets opened through net.Socket.prototype.connect (net.connect, and so http, https and tls): the host name
 *   is checked before connecting, and so is every address it resolves to, whichever lookup resolves it (a custom
 *   `lookup` option or one an http/https Agent passes down included); an outside one is refused before the socket
 *   connects. A string first argument is a unix socket path only when it does not read as a number (Node's own rule),
 *   so connect('443', host) is checked as a port;
 * - dns: lookup, resolve*, reverse and lookupService, in the callback, dns.promises and dns.Resolver forms, and
 *   whether the test reaches them through the default object, a named import (`import { lookup } from 'node:dns'`), a
 *   namespace import (`import * as dns from 'node:dns'`) or node:dns/promises. The name is checked before the resolver
 *   is called. A resolve* or reverse call for a loopback name or address is answered here, without a query (a resolver
 *   query always goes to the configured DNS server, which is not loopback): localhost -> 127.0.0.1 / ::1, a loopback
 *   address -> localhost, any other record type -> ENODATA. dns.lookup of a *.localhost name is answered here too
 *   (127.0.0.1 / ::1), since the system resolver would send it to the DNS server, and so is dns.lookup of localhost
 *   with family 6 (::1), which the system lookup sends to the DNS server when the hosts file has no `::1 localhost`
 *   line; any other dns.lookup of localhost, or of an IP literal, goes to the system lookup, which answers from the
 *   hosts file or the literal.
 * Named imports of node:net, node:http, node:https and node:tls need nothing extra: they all connect through
 * net.Socket.prototype.connect, which is patched on the prototype (the proof test covers named http, https and tls).
 * Each refusal throws (or rejects, for promise forms) naming the host, AND is recorded. After each test file, afterAll
 * fails the file if anything was recorded, so a test that catches the error still fails. A proof test that expects a
 * refusal clears the record after checking it.
 * Loopback names: localhost and *.localhost (answered locally as above). Loopback addresses: 127.x.x.x, ::1 in any
 * spelling, ::ffff:127.x.x.x.
 * Known gaps, none used by any test today:
 * - not guarded: dgram (UDP), child processes (child_process, which do not load this file), worker threads (each has
 *   its own copy of the builtins and globals), and anything that opens a socket without net.Socket.prototype.connect
 *   (Node's internal bindings, native addons);
 * - dns.lookup of localhost (other than family 6) goes to the system lookup: a hosts file with no localhost line at
 *   all would make it a DNS query, and if the hosts file maps it to an outside address, the connect check refuses that
 *   address but the plain dns.lookup call returns it;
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

// Every TCP socket that goes through net.Socket.prototype.connect (net.connect, and so http, https and tls): the host
// name is checked before connecting, and so is every address it resolves to, whichever lookup resolves it (a custom
// `lookup` option, or one an http/https Agent passes down, included). Node hands connect its normalized arguments as one
// array: [options, callback]; or the plain (port, host) / (path) forms.
/** Node's own rule (isPipeName in lib/net.js): a string is a unix socket path only when it does not read as a number. */
const isPipeName = (s: unknown): s is string => typeof s === 'string' && !(Number(s) >= 0);
/** An address a lookup returned: loopback only when it is an IP literal in the loopback range (a name is not an address). */
const isLoopbackAddress = (a: unknown): boolean => typeof a === 'string' && (net.isIPv4(a) || net.isIPv6(a)) && isLoopback(a);
type LookupCb = (err: unknown, address?: unknown, family?: unknown) => void;
/** Wraps the lookup Node will call for a loopback name so that an outside answer is refused and recorded, not connected to. */
const checkedLookup = (inner: AnyFn, where: string): AnyFn =>
  function (this: unknown, ...args: unknown[]) {
    const cb = args[args.length - 1];
    if (typeof cb !== 'function') return inner.apply(this, args);
    const done = cb as LookupCb;
    return inner.apply(this, [...args.slice(0, -1), (err: unknown, address?: unknown, family?: unknown) => {
      if (err) return done(err);
      const list = Array.isArray(address) ? address.map((a) => (a as { address?: unknown } | null)?.address) : [address];
      const outside = list.find((a) => !isLoopbackAddress(a));
      if (list.length === 0 || outside !== undefined) return done(refusal(`${where} resolved to ${String(outside)}`));
      return done(null, address, family);
    }]);
  };
const realConnect = net.Socket.prototype.connect as (...a: unknown[]) => Socket;
net.Socket.prototype.connect = function (this: Socket, ...args: unknown[]) {
  const top: unknown[] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  const first = top[0];
  if (isPipeName(first)) return realConnect.apply(this, args); // a unix socket path: local
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: string; port?: number; path?: string; lookup?: unknown };
    if (o.path) return realConnect.apply(this, args); // a unix socket path: local
    const host = o.host ?? 'localhost';
    if (!isLoopback(host)) refuse(`socket ${host}:${String(o.port)}`);
    // A name (not an IP literal) is resolved before connecting: check what it resolves to. Node calls options.lookup,
    // or dns.lookup when there is none (looked up at call time, so the guarded one).
    // Node's own rule: it skips the lookup only for a bare IP literal. A bracketed one ('[::1]', '[127.0.0.1]') is a
    // name to Node and goes to the lookup, so it is wrapped too.
    if (!net.isIPv4(host) && !net.isIPv6(host)) {
      const inner: AnyFn = typeof o.lookup === 'function'
        ? (o.lookup as AnyFn)
        : function (this: unknown, ...a: unknown[]) { return ((dns as unknown as { lookup: AnyFn }).lookup).apply(this, a); };
      // A copy, so the caller's options object is not changed; the array Node normalized keeps its own markers.
      top[0] = { ...o, lookup: checkedLookup(inner, `socket ${host}:${String(o.port)}`) };
    }
  } else {
    // (port[, host][, callback]), the port a number or a numeric string: rewritten into the options form exactly as
    // Node's normalizeArgs would, so the checks above (host, and what it resolves to) apply to it too.
    const opts: { port: unknown; host?: string } = { port: first };
    if (top.length > 1 && typeof top[1] === 'string') opts.host = top[1];
    const cb = args[args.length - 1];
    return (net.Socket.prototype.connect as (...a: unknown[]) => Socket).apply(this, typeof cb === 'function' ? [opts, cb] : [opts]);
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

/**
 * lookup: outside names are refused. A *.localhost name is answered here (127.0.0.1 / ::1, by the family asked for):
 * the system resolver would send it to the configured DNS server. So is localhost with family 6 (::1): with no
 * `::1 localhost` line in the hosts file, the system lookup would send an AAAA query. Any other lookup of localhost,
 * and IP literals, go to the real lookup, which answers them from the hosts file or the literal, with no query.
 */
const isSubLocalhost = (host: string): boolean => host.toLowerCase().replace(/\.$/, '').endsWith('.localhost');
const guardLookup = (real: AnyFn, what: string, asPromise: boolean): AnyFn => {
  const refused = guardFirst(real, what, asPromise);
  return function (this: unknown, ...args: unknown[]) {
    const host = args[0];
    const opt = args[1];
    const o = typeof opt === 'object' && opt !== null ? (opt as { family?: unknown; all?: unknown }) : {};
    const fam = typeof opt === 'number' ? opt : o.family === 'IPv4' ? 4 : o.family === 'IPv6' ? 6 : Number(o.family ?? 0);
    // localhost with family 6: the hosts file may have no `::1 localhost` line, and then the system lookup sends an AAAA
    // query to the DNS server; answered here instead.
    const local = typeof host === 'string' && (isSubLocalhost(host) || (fam === 6 && /^localhost\.?$/i.test(host)));
    if (!local) return refused.apply(this, args);
    if (fam !== 0 && fam !== 4 && fam !== 6) return real.apply(this, args); // Node throws its own argument error
    const all = [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }].filter((a) => !fam || a.family === fam);
    if (asPromise) return Promise.resolve(o.all === true ? all : all[0]);
    const cb = args[args.length - 1];
    if (typeof cb !== 'function') return real.apply(this, args); // no callback: let Node throw its own argument error
    const [one] = all as [{ address: string; family: number }];
    queueMicrotask(() => (o.all === true ? cb(null, all) : cb(null, one.address, one.family)));
    return undefined;
  };
};

const patchDns = (target: object, what: string, asPromise: boolean, withLookup: boolean): void => {
  const obj = target as Record<string, unknown>;
  if (withLookup) {
    if (typeof obj.lookup === 'function') obj.lookup = guardLookup(obj.lookup as AnyFn, `${what}.lookup`, asPromise);
    patch(obj, ['lookupService'], what, asPromise);
  }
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
