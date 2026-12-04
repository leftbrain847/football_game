// Types for licences/notices.mjs (plain Node, used by vite.config.ts and the tests).
import type { Plugin } from 'vite';
export interface FirstParty { path: string; name: string; note: string; metadata?: string }
export interface Policy {
  allow: string[]; output: string; placeholder: string; licenceFile: string; noticeFile: string; requireCopyrightLine: string[]; redFlags: string[];
  signatures: Record<string, { all: string[]; none?: string[] }>;
  virtual: { prefix: string; package: string; licenceEndsAt?: string }[];
  firstParty: FirstParty[];
  assets?: { name: string; files: string; licence: string; licenceFile: string; source?: string }[];
}
export interface LicenceFile { file: string; text: string }
export interface ShippedPackage { dir: string; name: string; version: string; declared: string; licences: LicenceFile[]; notices: LicenceFile[] }
export interface Notices { text: string; packages: { name: string; version: string; licence: string }[]; firstParty: string[]; assets: string[]; problems: string[] }
export interface Options { root?: string; policy?: Policy; title?: string; target?: string }
export const ROOT: string;
export const POLICY: Policy;
export function normalise(text: string): string;
export function identify(text: string, policy?: Policy): string[];
export function readPackage(dir: string, opts?: { policy?: Policy }): ShippedPackage;
export function checkPackage(p: ShippedPackage, policy?: Policy): { licence: string; problems: string[] };
export function buildNotices(ids: string[], opts?: Options): Notices;
export function jsLiteral(text: string): string;
export function bundledIds(bundle: Record<string, unknown>): string[];
export function thirdPartyNotices(opts?: Options): Plugin;
