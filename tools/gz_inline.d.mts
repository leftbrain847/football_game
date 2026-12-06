import type { Plugin } from 'vite';
export declare const GZ_INLINE: { query: string; level: number };
export declare function packGz(bytes: Uint8Array, level?: number): string;
export declare function gzInline(): Plugin;
