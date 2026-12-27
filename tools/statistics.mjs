const round = (ms) => Math.round(ms * 100) / 100;

/** Nearest-rank percentiles in milliseconds. */
export function summarize(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (p) => round(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? NaN);
  return { samples: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}

/** A result with errors or too few samples must not be reported. */
export function requireComplete(name, samples, errors, minimum) {
  if (errors > 0 || samples < minimum) {
    throw new Error(`${name} is not valid: ${samples} samples, ${errors} errors`);
  }
}
