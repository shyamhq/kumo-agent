// A leaf: host-name.ts brings this file into the supervisor's build (tsconfig.scripts.json, ES2022),
// so it imports nothing from the daemon, not even types.

/**
 * The handle (what people call it, e.g. `kumox-sg-rustic-jackal`) of the Kumo computer this daemon
 * runs on, from `PUBLIC_URL`, which `kumo-agent.service` sets to `https://code--<handle>.<zone>`
 * (the app's `kumo.label`).
 * Null anywhere else.
 */
export function readKumoHandle(publicUrl: string | undefined): string | null {
  const match = /^https:\/\/code--([^./]+)\.[^/]+\/?$/.exec(publicUrl ?? "");
  return match ? match[1] : null;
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
