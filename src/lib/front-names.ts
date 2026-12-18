/** Names for fronts made up during the game. A name is never used twice in one House. */
export const FRONT_NAMES = [
  "Progressive Democratic Front",
  "United Secular Front",
  "Democratic Progressive Alliance",
  "People's Democratic Front",
  "Social Justice Front",
  "United Democratic Front",
  "Peoples Alliance",
  "Social Front",
  "United Front",
  "Federal Front",
  "National Democratic Front",
  "Secular Democratic Alliance",
];

export function nextFrontName(used: ReadonlySet<string>): string {
  const free = FRONT_NAMES.find((name) => !used.has(name));
  if (free) return free;
  let n = 2;
  while (used.has(`${FRONT_NAMES[0]} ${n}`)) n += 1;
  return `${FRONT_NAMES[0]} ${n}`;
}
