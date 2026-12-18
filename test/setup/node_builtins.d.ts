// Minimal declarations for the Node builtins that test/setup/no_outside_network.ts and its proof test use.
// Why this file exists: @types/node is not a dependency of this repo, and adding one needs J's OK (CLAUDE.md: no new
// dependencies without asking). tsconfig `types` is left alone. Only the members used below are declared; extend them
// here when a test needs more. This file has no top-level import or export, so each `declare module` is ambient.

declare module 'node:net' {
  export class Socket {
    connect(...args: unknown[]): this;
    destroy(): this;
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
  export function get(url: string, cb: (res: unknown) => void): ClientRequest;
  const http: { createServer: typeof createServer; get: typeof get };
  export default http;
}

declare module 'node:dns' {
  export function lookup(hostname: string, ...rest: unknown[]): unknown;
  const dns: { lookup: typeof lookup };
  export default dns;
}
