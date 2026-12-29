/** Formats a duration in seconds as `m:ss` or `h:mm:ss`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const secondsLabel = String(secs).padStart(2, '0');

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${secondsLabel}`
    : `${minutes}:${secondsLabel}`;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Formats a past timestamp as a short relative time, e.g. `2h ago` or `Dec 12`. */
export function formatRelativeTime(
  timestamp: number,
  now = Date.now(),
): string {
  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < MINUTE_MS) return 'Just now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h ago`;

  const then = new Date(timestamp);
  const today = new Date(now);
  const startOfDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(today) - startOfDay(then)) / DAY_MS);
  if (days <= 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;

  return then.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: then.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}
