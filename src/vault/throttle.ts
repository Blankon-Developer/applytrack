const FREE_ATTEMPTS = 5;
const MAX_DELAY_SECONDS = 300;

// Milliseconds to wait after the given number of consecutive failed unlock attempts.
export function unlockDelay(failures: number): number {
  if (!Number.isInteger(failures) || failures <= FREE_ATTEMPTS) return 0;
  return Math.min(2 ** (failures - FREE_ATTEMPTS), MAX_DELAY_SECONDS) * 1000;
}

export function throttleMessage(remaining: number): string {
  const seconds = Math.max(1, Math.ceil(remaining / 1000));
  return `Too many attempts. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
}
