import { unstable_isUnrecognizedActionError } from "next/navigation";

const RELOAD_KEY = "stale-deploy-reload-at";
const RELOAD_COOLDOWN_MS = 30_000;

// A tab loaded before a deploy still holds the old build's server action
// ids, which the new server no longer recognizes. Reloading fetches the
// current build; the cooldown stops a reload loop if the error persists.
export function isStaleDeployError(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error);
}

export function reloadIfStaleDeploy(error: unknown): boolean {
  if (!isStaleDeployError(error)) return false;
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (Date.now() - last < RELOAD_COOLDOWN_MS) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}
