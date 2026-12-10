// A leaf: host-name.ts brings this file into the supervisor's build (tsconfig.scripts.json, ES2022),
// so it imports nothing from the daemon, not even types.

export interface KumoComputer {
  /** What people call the computer, e.g. `kumox-sg-rustic-jackal`. */
  handle: string;
  /** `<handle>.<zone>`; each of its addresses is `<prefix>--` on it. */
  host: string;
}

/**
 * The Kumo computer this daemon runs on, read from the address Kumo gives every app it runs:
 * `PUBLIC_URL=https://<port>--<handle>.<zone>`. Null anywhere else.
 */
export function readKumoComputer(publicUrl: string | undefined): KumoComputer | null {
  const match = /^https:\/\/\d+--(([^./]+)\.[^/]+)\/?$/.exec(publicUrl ?? "");
  return match ? { host: match[1], handle: match[2] } : null;
}

/**
 * Agent37 sleeps an idle Kumo computer, and an agent's work only reaches out, so while `isBusy()`
 * this pings the computer's own Agent37 address (the hostname is the instance id). Returns the stop.
 */
export function keepKumoComputerAwake(isBusy: () => boolean, hostname: string): () => void {
  const url = `https://kw-${hostname}.agent37.app/`;
  // Under Agent37's shortest idle timeout (5 min), so one missed ping still leaves a margin.
  const timer = setInterval(() => {
    if (isBusy()) fetch(url, { method: "HEAD" }).catch(() => undefined);
  }, 2 * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
