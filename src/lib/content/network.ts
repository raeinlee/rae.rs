// A private build reads the owner's drafts, so it runs only in a process whose network access is
// denied (R-PUB-04, §2.5, §4.7, ADR-0113): `pnpm preview:private` starts it under Node's
// permission model without --allow-net. The content step checks that before it reads anything,
// so a private build started any other way stops.

/** What a private build says when its process could reach the network. */
export const NETWORK_REFUSAL =
  'A private build runs only with network access denied: start it with pnpm preview:private <store>';

/** The part of Node's process.permission this needs. */
export interface Permission {
  has(scope: string): boolean;
}

/** Fails unless `permission` is Node's permission model with network access denied. */
export function requireNetworkDenied(permission: Permission | undefined): void {
  if (permission?.has('net') !== false) throw new Error(NETWORK_REFUSAL);
}
