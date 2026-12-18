/**
 * Tests reach loopback only. Loaded before every test file (vite.config.ts and vitest.tune.config.ts list it in
 * `setupFiles`). A fetch, WebSocket or socket to any other host throws at once, naming the host, so the test that tried
 * fails. Nothing is sent: the connection is refused before DNS or a socket opens.
 * Loopback (localhost, 127.x.x.x, ::1) stays open so a test can run its own local server.
 * dns.lookup is refused for outside names too. Not covered: dgram (UDP); no test uses it today.
 */
import dns from 'node:dns';
import net, { type Socket } from 'node:net';

const isLoopback = (host: string): boolean => {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (net.isIPv4(h)) return h.startsWith('127.');
  if (net.isIPv6(h)) return h === '::1';
  return false;
};

const refuse = (where: string): never => {
  throw new Error(`test tried to reach an outside host: ${where} (tests may reach loopback only; see test/setup/no_outside_network.ts)`);
};

// fetch: a relative URL stays local; a data: or blob: URL does not leave the process.
// A refused fetch rejects (as a network error would), so `await fetch(...)` in a test fails with the host named.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const raw = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
  const u = new URL(raw, 'http://localhost/');
  if ((u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:') && !isLoopback(u.hostname)) refuse(u.host);
  return realFetch(input, init);
}) as typeof fetch;

// Every TCP socket (net.connect, http, https, tls and WebSocket clients all end here): check the host before connecting.
// Node hands connect its normalized arguments as one array: [options, callback]; or the plain (port, host) form.
const realConnect = net.Socket.prototype.connect as (...a: unknown[]) => Socket;
net.Socket.prototype.connect = function (this: Socket, ...args: unknown[]) {
  const top: unknown[] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  const first = top[0];
  if (typeof first === 'string') return realConnect.apply(this, args); // a unix socket path: local
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: string; port?: number; path?: string };
    if (o.path) return realConnect.apply(this, args); // a unix socket path: local
    if (!isLoopback(o.host ?? 'localhost')) refuse(`${o.host}:${o.port}`);
  } else {
    const host = typeof top[1] === 'string' ? top[1] : 'localhost';
    if (!isLoopback(host)) refuse(`${host}:${String(first)}`);
  }
  return realConnect.apply(this, args);
} as typeof realConnect;

// Name lookups for outside hosts are refused before any resolver is asked.
const realLookup = dns.lookup;
dns.lookup = ((hostname: string, ...rest: unknown[]) => {
  if (typeof hostname === 'string' && !isLoopback(hostname)) refuse(hostname);
  return (realLookup as (...a: unknown[]) => unknown)(hostname, ...rest);
}) as typeof dns.lookup;
