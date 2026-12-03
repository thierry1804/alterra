export function dedupeInFlight<A extends unknown[], T>(
  keyOf: (...args: A) => string,
  task: (...args: A) => Promise<T>,
): (...args: A) => Promise<T> {
  const running = new Map<string, Promise<T>>();
  return (...args: A) => {
    const key = keyOf(...args);
    const existing = running.get(key);
    if (existing) return existing;
    const promise = task(...args).finally(() => running.delete(key));
    running.set(key, promise);
    return promise;
  };
}
