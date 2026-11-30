/**
 * Repeatable randomness. A game's ID is turned into a seed, so the same game always plays out the
 * same way (useful for reproducing a bug) while different games still differ.
 */

/** Turns any text (for example a game ID plus a purpose) into a 32-bit seed. */
export function stableSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A small, fast generator (mulberry32) that returns numbers in [0, 1) like Math.random. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (((value ^ (value >>> 14)) >>> 0) / 4294967296);
  };
}

let current: () => number = Math.random;

/** The generator for code that is not handed one directly. Plain Math.random outside runSeeded. */
export function rand(): number {
  return current();
}

/** Runs `fn` with `rand()` drawing from a generator seeded by `seed`, then restores the previous one. */
export function runSeeded<T>(seed: string, fn: () => T): T {
  const previous = current;
  current = seededRandom(stableSeed(seed));
  try {
    return fn();
  } finally {
    current = previous;
  }
}
