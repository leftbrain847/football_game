// Minimal declarations for the Node builtins that test/setup/no_outside_network.ts and its proof test use.
// Why this file exists: @types/node is not a dependency of this repo, and adding one needs J's OK (CLAUDE.md: no new
// dependencies without asking). tsconfig `types` is left alone. Only the members used below are declared; extend them
// here when a test needs more. This file has no top-level import or export, so each `declare module` is ambient.

declare module 'node:net' {
  export class Socket {
    connect(...args: unknown[]): this;
    destroy(): this;
    on(event: string, listener: (...args: unknown[]) => void): this;
  }
  export function connect(...args: unknown[]): Socket;
  export function isIPv4(input: string): boolean;
  export function isIPv6(input: string): boolean;
  const net: { Socket: typeof Socket; connect: typeof connect; isIPv4: typeof isIPv4; isIPv6: typeof isIPv6 };
  export default net;
}

declare module 'node:http' {
  export interface ServerResponse {
    end(body?: string): void;
  }
  export interface Server {
    listen(port: number, host: string, cb: () => void): this;
    address(): { port: number } | string | null;
    close(cb?: () => void): this;
  }
  export interface ClientRequest {
    on(event: 'error', listener: (err: Error) => void): this;
  }
  export function createServer(handler: (req: unknown, res: ServerResponse) => void): Server;
  export function get(url: string | Record<string, unknown>, cb: (res: unknown) => void): ClientRequest;
  export class Agent {
    constructor(options?: Record<string, unknown>);
    destroy(): void;
  }
  const http: { createServer: typeof createServer; get: typeof get; Agent: typeof Agent };
  export default http;
}

declare module 'node:dns' {
  // The parts the guard patches are reached through this object; their shapes are not declared here.
  const dns: Record<string, unknown>;
  export default dns;
  // Named exports, for the proof test's named and namespace imports.
  export const lookup: (...args: unknown[]) => unknown;
  export const resolve4: (...args: unknown[]) => unknown;
  export const Resolver: new () => {
    setServers(servers: string[]): void;
    resolve4(...args: unknown[]): unknown;
  };
}

declare module 'node:dns/promises' {
  export const lookup: (host: string) => Promise<unknown>;
  export const resolve4: (host: string) => Promise<unknown>;
}

declare module 'node:https' {
  export function get(url: string, cb: (res: unknown) => void): { on(event: 'error', listener: (err: Error) => void): unknown };
}

declare module 'node:tls' {
  export function connect(options: { host: string; port: number }): { on(event: 'error', listener: (err: Error) => void): unknown };
}

declare module 'node:module' {
  export function syncBuiltinESMExports(): void;
}

declare module 'node:child_process' {
  export function spawnSync(
    command: string,
    args: string[],
    options: { encoding: 'utf8'; timeout?: number; cwd?: string },
  ): { status: number | null; stdout: string; stderr: string };
}
