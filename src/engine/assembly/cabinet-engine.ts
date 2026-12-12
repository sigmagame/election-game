import ministriesData from "@/data/state-ministries.json";
import type { AssemblyGovernmentOutcome } from "@/engine/assembly/voting-engine";

export const ASSEMBLY_CABINET_SAVE_KEY = "indian-election-simulator:assembly-cabinet";

/**
 * The state cabinet is a flat list of posts, with no tiers and no categories. Every ministry has a Minister,
 * worth 4 points. The 35 Ministers are the cabinet proper: seat share decides how many points each ruling
 * party may spend on them. Seven ministries also have a Deputy Minister (2 points). Deputies work like
 * Regular Ministers of State in the Lok Sabha: optional extras handed out after the main cabinet, outside the
 * point total, and limited by how many a party may hold. The Deputy Chief Minister is not a cabinet post
 * either: it costs no cabinet points and goes to any party the player picks. In negotiation it is worth two
 * Ministers.
 */
export const MINISTER_POINTS = 4;
export const DEPUTY_POINTS = 2;
export type PostKind = "MINISTER" | "DEPUTY";
/** Deputy posts get ids from here up: the Deputy of ministry 7 is post 107. */
export const DEPUTY_ID_BASE = 100;

/** What the Deputy Chief Minister post is worth in negotiation: two Ministers. It is never part of the cabinet points. */
export const DEPUTY_CM_POINTS = 2 * MINISTER_POINTS;

export interface AssemblyMinistry {
  /** Unique post id: the ministry's id for a Minister, 100 + the ministry's id for its Deputy. */
  id: number;
  ministryId: number;
  ministryName: string;
  /** The post title, e.g. "Home Minister" or "Deputy Home Minister". */
  name: string;
  kind: PostKind;
  points: number;
}

export interface CabinetParty {
  partyId: string;
  seats: number;
  /** Ministry points this party may hold. Always even; the entitlements of all parties add up to the total. */
  entitlement: number;
  /**
   * Posts a negotiated deal promised this party. It gets exactly these Ministers and Deputy Ministers
   * (the Ministers are its whole entitlement), and no deputy beyond the promised ones.
   */
  negotiated?: NegotiatedPosts;
}

export interface NegotiatedPosts {
  ministers: number;
  deputies: number;
}

export interface CabinetAssignment {
  ministryId: number;
  partyId: string;
}

export interface AssemblyCabinetSave {
  schemaVersion: 3;
  gameId: string;
  groupName: string;
  chiefMinisterPartyId: string;
  totalPoints: number;
  parties: CabinetParty[];
  assignments: CabinetAssignment[];
  /** True when the parties shared the ministries without the player (the player sits in opposition). */
  autoAllocated: boolean;
  confirmed: boolean;
  /** Party holding the Deputy Chief Minister post, or null for none. It sits outside the point system. */
  deputyChiefMinisterPartyId: string | null;
  /** False until the player has answered whether to appoint a Deputy Chief Minister. */
  deputyCmDecided: boolean;
  /** The election this cabinet is for, which fixes its legal size. Older saves have none and use every post. */
  limits?: { totalSeats: number; state: string };
  /** The ministries the player picked for the cabinet, out of the whole list. None means the default first ministries. */
  selectedMinisterIds?: number[];
  updatedAt: string;
}

type RawMinistry = { id: number; name: string; minister: string; deputy?: string };

export function buildAssemblyMinistries(): AssemblyMinistry[] {
  return (ministriesData.ministries as RawMinistry[]).flatMap((ministry) => {
    const posts: AssemblyMinistry[] = [
      {
        id: ministry.id,
        ministryId: ministry.id,
        ministryName: ministry.name,
        name: ministry.minister,
        kind: "MINISTER",
        points: MINISTER_POINTS,
      },
    ];
    if (ministry.deputy)
      posts.push({
        id: DEPUTY_ID_BASE + ministry.id,
        ministryId: ministry.id,
        ministryName: ministry.name,
        name: ministry.deputy,
        kind: "DEPUTY",
        points: DEPUTY_POINTS,
      });
    return posts;
  });
}

export const ASSEMBLY_MINISTRIES = buildAssemblyMinistries();
export const MINISTER_COUNT = ASSEMBLY_MINISTRIES.filter((post) => post.kind === "MINISTER").length;
export const DEPUTY_COUNT = ASSEMBLY_MINISTRIES.filter((post) => post.kind === "DEPUTY").length;
/** The cabinet proper: every Minister. Its points are what the parties share. */
export const MINISTER_POSTS = ASSEMBLY_MINISTRIES.filter((post) => post.kind === "MINISTER");
export const DEPUTY_POSTS = ASSEMBLY_MINISTRIES.filter((post) => post.kind === "DEPUTY");
const MINISTER_POSTS_ALL = MINISTER_POSTS;
const DEPUTY_POSTS_ALL = DEPUTY_POSTS;
export const TOTAL_MINISTRY_POINTS = MINISTER_POSTS.reduce((sum, ministry) => sum + ministry.points, 0);

/** Every post's points together, Deputies included. Negotiation packages are still priced against this. */
export const TOTAL_POINTS_WITH_DEPUTIES = ASSEMBLY_MINISTRIES.reduce((sum, post) => sum + post.points, 0);

/**
 * The most ministers a government may have, the Chief Minister included, and the law behind it. A State's Council of
 * Ministers is at most 15% of its Assembly (Article 164(1A)), never fewer than 12. Delhi (Article 239AA(4)) and Jammu and
 * Kashmir (Reorganisation Act 2019, s. 53) are held to 10% of the House; neither text sets a minimum. Puducherry is a Union territory without a statutory number (the Government of
 * Union Territories Act, ss. 44-45, sets none and Article 164(1A) does not apply), so the game keeps its long-standing
 * convention of six. Any ruling group in these Assemblies holds a majority, which is always more than the cap, so a
 * cabinet can never need more ministers than the group has members.
 */
export function ministryCap(totalSeats: number, state: string): { cap: number; rule: string } {
  const name = state.trim().toLowerCase();
  if (name === "delhi") return { cap: Math.floor(totalSeats * 0.1), rule: "10% of the Assembly (Article 239AA(4))" };
  if (name === "jammu and kashmir" || name === "jammu & kashmir")
    return { cap: Math.floor(totalSeats * 0.1), rule: "10% of the Assembly (Jammu and Kashmir Reorganisation Act, 2019, s. 53)" };
  if (name === "puducherry") return { cap: 6, rule: "by convention a six-member Council of Ministers; the Government of Union Territories Act sets no number" };
  return { cap: Math.max(12, Math.floor(totalSeats * 0.15)), rule: "15% of the Assembly, at least 12 (Article 164(1A))" };
}

export interface MinistryProfile {
  /** The legal ceiling on ministers, Chief Minister included. */
  cap: number;
  rule: string;
  /** Posts this game's cabinet really has: Ministers and Deputy Ministers together never pass the cap. */
  ministerCount: number;
  deputyCount: number;
  ministries: AssemblyMinistry[];
  ministerPosts: AssemblyMinistry[];
  deputyPosts: AssemblyMinistry[];
  /** Points the ruling parties share (Ministers only). */
  totalMinisterPoints: number;
  /** Every post's points, Deputies included. */
  totalPointsWithDeputies: number;
}

function profileFrom(
  cap: number,
  rule: string,
  ministers: AssemblyMinistry[],
  deputies: AssemblyMinistry[],
  limits?: { ministers: number; deputies: number },
): MinistryProfile {
  const ministerCount = limits?.ministers ?? ministers.length;
  const deputyCount = limits?.deputies ?? deputies.length;
  return {
    cap,
    rule,
    ministerCount,
    deputyCount,
    ministries: [...ministers, ...deputies],
    ministerPosts: ministers,
    deputyPosts: deputies,
    // The points to share belong to the cabinet's full size, even while the player is still swapping ministries.
    totalMinisterPoints: ministerCount * MINISTER_POINTS,
    totalPointsWithDeputies: ministerCount * MINISTER_POINTS + deputyCount * DEPUTY_POINTS,
  };
}

/** Every post the game has, with no legal cap applied. Used by saves that predate the cap. */
export const FULL_MINISTRY_PROFILE: MinistryProfile = profileFrom(
  ASSEMBLY_MINISTRIES.length,
  "no cap",
  ASSEMBLY_MINISTRIES.filter((post) => post.kind === "MINISTER"),
  ASSEMBLY_MINISTRIES.filter((post) => post.kind === "DEPUTY"),
);

/**
 * The cabinet a state of this size can have. Ministers and Deputy Ministers share the legal cap, about one Deputy in
 * six posts. The most senior ministries (the start of the list) are kept first, and Deputies go with them.
 */
export function ministryProfile(totalSeats: number, state: string): MinistryProfile {
  const { cap, rule } = ministryCap(totalSeats, state);
  const total = Math.min(cap, ASSEMBLY_MINISTRIES.length);
  const eligible = DEPUTY_POSTS_ALL.map((post) => post.ministryId);
  let ministers = Math.min(MINISTER_COUNT, total - Math.max(1, Math.round(total / 6)));
  const reachable = eligible.filter((id) => id <= ministers).length;
  const deputies = Math.min(Math.max(1, Math.round(total / 6)), reachable, DEPUTY_COUNT);
  ministers = Math.min(MINISTER_COUNT, total - deputies);
  return profileFrom(
    cap,
    rule,
    MINISTER_POSTS_ALL.slice(0, ministers),
    DEPUTY_POSTS_ALL.filter((post) => post.ministryId <= ministers),
    { ministers, deputies },
  );
}

/** The ministries the cabinet starts with: the first ones on the list, as many as the legal limit allows. */
export function defaultMinisterIds(totalSeats: number, state: string): number[] {
  return ministryProfile(totalSeats, state).ministerPosts.map((post) => post.id);
}

/**
 * How many optional Deputy Minister posts a party may hold: its share of the points, rounded up, so the
 * limits always cover every deputy post between the parties.
 */
export function deputyRoom(
  entitlement: number,
  totalPoints: number = TOTAL_MINISTRY_POINTS,
  deputyCount: number = DEPUTY_COUNT,
): number {
  return Math.ceil((deputyCount * entitlement) / totalPoints);
}

/** Deputy posts a party may hold: exactly the deputies it was promised, else its share of the points. */
export function partyDeputyRoom(
  party: CabinetParty,
  totalPoints: number = TOTAL_MINISTRY_POINTS,
  deputyCount: number = DEPUTY_COUNT,
): number {
  return party.negotiated ? party.negotiated.deputies : deputyRoom(party.entitlement, totalPoints, deputyCount);
}

type NegotiationOfferLike = {
  id: string;
  status: string;
  arrangement: string;
  terms: string;
  playerAsks?: boolean;
  targetPartyIds: string[];
};

/** The Ministers and Deputy Ministers in an offer's terms, or null when it carries no state package. */
export function parseStatePosts(terms: string): NegotiatedPosts | null {
  const match = terms.match(/(\d+) Ministers?; (\d+) Deputy Ministers?/i);
  return match ? { ministers: Number(match[1]), deputies: Number(match[2]) } : null;
}

/**
 * The posts each party was promised in accepted JOIN deals, as exact counts. When a party has several
 * deals, the richest one counts. Deputy Chief Minister is handled separately.
 */
export function negotiatedAssemblyTerms(
  save: { offers: NegotiationOfferLike[] },
  playerPartyId: string,
): Record<string, NegotiatedPosts> {
  const promised: Record<string, NegotiatedPosts> = {};
  const worth = (posts: NegotiatedPosts) => posts.ministers * MINISTER_POINTS + posts.deputies * DEPUTY_POINTS;
  for (const offer of save.offers) {
    if (offer.status !== "ACCEPTED" || offer.arrangement !== "JOIN") continue;
    const posts = parseStatePosts(offer.terms);
    if (!posts || (posts.ministers === 0 && posts.deputies === 0)) continue;
    const recipient =
      offer.id.startsWith("INCOMING-") || offer.playerAsks ? playerPartyId : (offer.targetPartyIds[0] ?? playerPartyId);
    if (!promised[recipient] || worth(posts) > worth(promised[recipient])) promised[recipient] = posts;
  }
  return promised;
}

function largestRemainder(total: number, weights: Array<{ partyId: string; seats: number }>) {
  const sum = weights.reduce((n, party) => n + party.seats, 0);
  const shares: Record<string, number> = Object.fromEntries(
    weights.map((party) => [party.partyId, 0]),
  );
  if (!sum || total <= 0) return shares;
  const raw = weights.map((party) => {
    const value = (total * party.seats) / sum;
    return { partyId: party.partyId, base: Math.floor(value), fraction: value - Math.floor(value) };
  });
  let left = total - raw.reduce((n, party) => n + party.base, 0);
  for (const party of [...raw].sort(
    (a, b) => b.fraction - a.fraction || a.partyId.localeCompare(b.partyId),
  )) {
    if (left <= 0) break;
    party.base += 1;
    left -= 1;
  }
  for (const party of raw) shares[party.partyId] = party.base;
  return shares;
}

/**
 * Splits the ministry points between the ruling parties. Points move in steps of 2 (a Deputy Minister),
 * so the split is worked out in units of 2. Every party that won a seat is guaranteed 2 units (4 points,
 * enough for a Minister); the rest follow seat share, largest remainder first.
 */
export function buildCabinetParties(
  partySeats: Record<string, number>,
  totalPoints: number = TOTAL_MINISTRY_POINTS,
  withDeputyPoints = false,
  promised: Record<string, NegotiatedPosts> = {},
): CabinetParty[] {
  // Ministers cost 4, so points move in steps of 4 (steps of 2 only if Deputy Ministers were in the pool).
  const step = withDeputyPoints ? DEPUTY_POINTS : MINISTER_POINTS;
  const parties = Object.entries(partySeats)
    .filter(([, seats]) => seats > 0)
    .map(([partyId, seats]) => ({ partyId, seats, entitlement: 0 }) as CabinetParty)
    .sort((a, b) => b.seats - a.seats || a.partyId.localeCompare(b.partyId));
  if (!parties.length) return [];

  // A small cabinet (Delhi, Puducherry) can seat fewer ministers than there are ruling parties: the largest parties
  // hold the Ministers and the rest keep no points.
  const holders0 = parties.slice(0, Math.max(1, Math.floor(totalPoints / MINISTER_POINTS)));

  // Pass 1: parties with a negotiated deal get exactly the Ministers they were promised. Every other party keeps
  // at least one Minister's worth of points, so a deal can never take the last posts from an ally.
  const dealt = holders0.filter((party) => (promised[party.partyId]?.ministers ?? 0) > 0);
  const others = holders0.filter((party) => !dealt.includes(party));
  let spare = Math.floor(totalPoints / step) * step - others.length * MINISTER_POINTS;
  let reservedPoints = 0;
  for (const party of dealt) {
    const wanted = promised[party.partyId].ministers * MINISTER_POINTS;
    const given = Math.max(MINISTER_POINTS, Math.min(wanted, spare - (dealt.length - dealt.indexOf(party) - 1) * MINISTER_POINTS));
    party.entitlement = given;
    party.negotiated = { ministers: given / MINISTER_POINTS, deputies: promised[party.partyId].deputies };
    spare -= given;
    reservedPoints += given;
  }
  // Parties promised only deputies get them, but their Ministers follow seat share like everyone else.
  for (const party of others) {
    const deals = promised[party.partyId];
    if (deals && deals.deputies > 0) party.negotiated = { ministers: 0, deputies: deals.deputies };
  }

  // Pass 2: everyone else shares the remaining points by seat share (each guaranteed one Minister).
  const pool = Math.floor((totalPoints - reservedPoints) / step) * step;
  const units = Math.floor(pool / step);
  if (!others.length) {
    // Every party has a deal: the points the deals left over still have to be spent, by seat share.
    const shares = largestRemainder(Math.floor(pool / step), dealt);
    for (const party of dealt) party.entitlement += (shares[party.partyId] ?? 0) * step;
    return parties;
  }
  const floor = Math.min(MINISTER_POINTS / step, Math.floor(units / others.length));
  const funded = Math.min(others.length, units);
  const base = floor > 0 ? floor : 1;
  others.slice(0, floor > 0 ? others.length : funded).forEach((party) => {
    party.entitlement = base;
  });
  const holders = others.filter((party) => party.entitlement > 0);
  const shares = largestRemainder(units - base * holders.length, holders);
  holders.forEach((party) => {
    party.entitlement = (party.entitlement + (shares[party.partyId] ?? 0)) * step;
  });
  return parties;
}

/** Greedy: Ministers first, each to the party with the most points left to spend, then the Deputies. */
function allocateGreedily(
  parties: CabinetParty[],
  ministries: AssemblyMinistry[],
): CabinetAssignment[] | null {
  const remaining = new Map(parties.map((party) => [party.partyId, party.entitlement]));
  const seats = new Map(parties.map((party) => [party.partyId, party.seats]));
  const assignments: CabinetAssignment[] = [];
  const ordered = [...ministries].sort((a, b) => b.points - a.points || a.id - b.id);
  for (const ministry of ordered) {
    const pick = [...remaining.entries()]
      .filter(([, left]) => left >= ministry.points)
      .sort(
        (a, b) =>
          b[1] - a[1] ||
          (seats.get(b[0]) ?? 0) - (seats.get(a[0]) ?? 0) ||
          a[0].localeCompare(b[0]),
      )[0];
    if (!pick) return null;
    remaining.set(pick[0], pick[1] - ministry.points);
    assignments.push({ ministryId: ministry.id, partyId: pick[0] });
  }
  return [...remaining.values()].every((left) => left === 0) ? assignments : null;
}

/**
 * Exact search used when the greedy pass gets stuck: decides how many Ministers each party takes so
 * that the Deputy posts fill every gap and each party lands exactly on its entitlement.
 */
function allocateExactly(
  parties: CabinetParty[],
  ministries: AssemblyMinistry[],
): CabinetAssignment[] | null {
  const ministers = ministries.filter((post) => post.kind === "MINISTER").sort((a, b) => a.id - b.id);
  const deputies = ministries.filter((post) => post.kind === "DEPUTY").sort((a, b) => a.id - b.id);
  const layers: Array<Map<number, { prev: number; count: number }>> = [new Map([[0, { prev: -1, count: 0 }]])];
  for (const party of parties) {
    const next = new Map<number, { prev: number; count: number }>();
    for (const used of layers[layers.length - 1].keys()) {
      const most = Math.min(ministers.length - used, Math.floor(party.entitlement / MINISTER_POINTS));
      for (let count = 0; count <= most; count += 1) {
        const target = used + count;
        if (!next.has(target)) next.set(target, { prev: used, count });
      }
    }
    layers.push(next);
  }
  let state = ministers.length;
  if (!layers[layers.length - 1].has(state)) return null;
  const picks: number[] = [];
  for (let index = parties.length; index > 0; index -= 1) {
    const step = layers[index].get(state)!;
    picks[index - 1] = step.count;
    state = step.prev;
  }
  const minister = [...ministers];
  const deputy = [...deputies];
  const assignments: CabinetAssignment[] = [];
  parties.forEach((party, index) => {
    const count = picks[index];
    const spare = (party.entitlement - count * MINISTER_POINTS) / DEPUTY_POINTS;
    for (let i = 0; i < count; i += 1) {
      const post = minister.shift();
      if (post) assignments.push({ ministryId: post.id, partyId: party.partyId });
    }
    for (let i = 0; i < spare; i += 1) {
      const post = deputy.shift();
      if (post) assignments.push({ ministryId: post.id, partyId: party.partyId });
    }
  });
  return assignments.length === ministries.length ? assignments : null;
}

/** A complete, valid split of every ministry that respects each party's entitlement. */
export function autoAllocateMinistries(
  parties: CabinetParty[],
  ministries: AssemblyMinistry[] = MINISTER_POSTS,
): CabinetAssignment[] {
  const assignments = allocateGreedily(parties, ministries) ?? allocateExactly(parties, ministries);
  if (!assignments) throw new Error("No valid ministry split exists for these entitlements.");
  return assignments.sort((a, b) => a.ministryId - b.ministryId);
}

export function createAssemblyCabinet(
  gameId: string,
  outcome: AssemblyGovernmentOutcome,
  negotiatedDeputyCmPartyId: string | null = null,
  promised: Record<string, NegotiatedPosts> = {},
  limits?: { totalSeats: number; state: string },
): AssemblyCabinetSave {
  const profile = limits ? ministryProfile(limits.totalSeats, limits.state) : FULL_MINISTRY_PROFILE;
  if (!outcome.rulingGroup || !outcome.chiefMinisterPartyId) {
    throw new Error("A cabinet can be formed only by a group that holds a majority.");
  }
  return {
    schemaVersion: 3,
    gameId,
    groupName: outcome.rulingGroup.name,
    chiefMinisterPartyId: outcome.chiefMinisterPartyId,
    totalPoints: profile.totalMinisterPoints,
    parties: buildCabinetParties(outcome.rulingGroup.partySeats, profile.totalMinisterPoints, false, promised),
    assignments: [],
    autoAllocated: false,
    confirmed: false,
    deputyChiefMinisterPartyId: negotiatedDeputyCmPartyId,
    deputyCmDecided: Boolean(negotiatedDeputyCmPartyId),
    ...(limits ? { limits } : {}),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Gives every party the Deputy Ministers a negotiated deal promised it (and only those). Deputies it already
 * holds count; the rest come from the free posts, those attached to its own ministries first.
 */
export function assignPromisedDeputies(
  parties: CabinetParty[],
  assignments: CabinetAssignment[],
  profile: MinistryProfile = FULL_MINISTRY_PROFILE,
): CabinetAssignment[] {
  const next = [...assignments];
  for (const party of parties) {
    const promised = party.negotiated?.deputies ?? 0;
    let held = next.filter((item) => item.partyId === party.partyId && item.ministryId >= DEPUTY_ID_BASE).length;
    if (held >= promised) continue;
    const free = profile.deputyPosts.filter((post) => !next.some((item) => item.ministryId === post.id)).sort(
      (a, b) =>
        Number(next.some((item) => item.ministryId === b.ministryId && item.partyId === party.partyId)) -
          Number(next.some((item) => item.ministryId === a.ministryId && item.partyId === party.partyId)) || a.id - b.id,
    );
    for (const post of free) {
      if (held >= promised) break;
      next.push({ ministryId: post.id, partyId: party.partyId });
      held += 1;
    }
  }
  return next;
}

/**
 * AI governments: promised deputies first, then each Deputy Minister goes to the party that holds the Minister
 * of its ministry, as far as that party's room allows.
 */
export function autoAssignDeputies(
  parties: CabinetParty[],
  assignments: CabinetAssignment[],
  profile: MinistryProfile = FULL_MINISTRY_PROFILE,
): CabinetAssignment[] {
  const kept = assignPromisedDeputies(
    parties,
    assignments.filter((item) => item.ministryId < DEPUTY_ID_BASE),
    profile,
  );
  const held = new Map<string, number>();
  for (const item of kept) if (item.ministryId >= DEPUTY_ID_BASE) held.set(item.partyId, (held.get(item.partyId) ?? 0) + 1);
  for (const deputy of profile.deputyPosts) {
    if (kept.filter((item) => item.ministryId >= DEPUTY_ID_BASE).length >= profile.deputyCount) break;
    if (kept.some((item) => item.ministryId === deputy.id)) continue;
    const parent = kept.find((item) => item.ministryId === deputy.ministryId);
    const party = parties.find((item) => item.partyId === parent?.partyId);
    if (!party || party.negotiated || (held.get(party.partyId) ?? 0) >= partyDeputyRoom(party, profile.totalMinisterPoints, profile.deputyCount)) continue;
    held.set(party.partyId, (held.get(party.partyId) ?? 0) + 1);
    kept.push({ ministryId: deputy.id, partyId: party.partyId });
  }
  return kept;
}

/** The cabinet this save was made for. */
export function profileOfSave(save: {
  limits?: { totalSeats: number; state: string };
  selectedMinisterIds?: number[];
}): MinistryProfile {
  if (!save.limits) return FULL_MINISTRY_PROFILE;
  const base = ministryProfile(save.limits.totalSeats, save.limits.state);
  if (!save.selectedMinisterIds) return base;
  const chosen = new Set(save.selectedMinisterIds);
  const ministers = MINISTER_POSTS_ALL.filter((post) => chosen.has(post.id));
  const deputies = DEPUTY_POSTS_ALL.filter((post) => chosen.has(post.ministryId));
  return profileFrom(base.cap, base.rule, ministers, deputies, { ministers: base.ministerCount, deputies: base.deputyCount });
}

/** How many ministries the player must pick and how many deputies may be named, from the legal limit. */
export function cabinetRequirement(save: { limits?: { totalSeats: number; state: string } }): { ministers: number; deputies: number } {
  const base = save.limits ? ministryProfile(save.limits.totalSeats, save.limits.state) : FULL_MINISTRY_PROFILE;
  return { ministers: base.ministerCount, deputies: base.deputyCount };
}

/** Picks or drops one ministry. Dropping removes the party that held it and the deputy attached to it. */
export function toggleMinistrySelection(save: AssemblyCabinetSave, ministryId: number): AssemblyCabinetSave {
  const need = cabinetRequirement(save).ministers;
  const current = new Set(
    save.selectedMinisterIds ?? (save.limits ? defaultMinisterIds(save.limits.totalSeats, save.limits.state) : MINISTER_POSTS_ALL.map((post) => post.id)),
  );
  if (current.has(ministryId)) {
    current.delete(ministryId);
    return {
      ...save,
      selectedMinisterIds: [...current].sort((a, b) => a - b),
      assignments: save.assignments.filter((item) => item.ministryId !== ministryId && item.ministryId !== DEPUTY_ID_BASE + ministryId),
      confirmed: false,
    };
  }
  if (current.size >= need) throw new Error(`The cabinet is full: the legal limit allows ${need} ministries here. Drop one first.`);
  current.add(ministryId);
  return { ...save, selectedMinisterIds: [...current].sort((a, b) => a - b), confirmed: false };
}

/** Points each party has spent so far. */
export function cabinetPointsUsed(save: AssemblyCabinetSave): Record<string, number> {
  const used: Record<string, number> = {};
  for (const assignment of save.assignments) {
    const ministry = ASSEMBLY_MINISTRIES.find((item) => item.id === assignment.ministryId);
    // Deputy Ministers are optional extras outside the points.
    if (ministry && ministry.kind === "MINISTER" && assignment.partyId)
      used[assignment.partyId] = (used[assignment.partyId] ?? 0) + ministry.points;
  }
  return used;
}

export interface CabinetValidation {
  ok: boolean;
  unassignedMinistryIds: number[];
  overBudgetPartyIds: string[];
  partiesWithoutMinistry: string[];
  overDeputyRoomPartyIds: string[];
  /** Parties short of the Ministers or Deputy Ministers a negotiated deal promised them. */
  unmetPromisePartyIds: string[];
  /** The cabinet has fewer ministries picked than the legal limit allows. */
  ministriesToPick: number;
  /** More deputy ministers named than the legal limit allows. */
  overDeputyLimit: boolean;
}

export function validateCabinet(save: AssemblyCabinetSave): CabinetValidation {
  const profile = profileOfSave(save);
  const used = cabinetPointsUsed(save);
  const assigned = new Set(
    save.assignments.filter((item) => item.partyId).map((item) => item.ministryId),
  );
  const unassignedMinistryIds = profile.ministerPosts.filter(
    (ministry) => !assigned.has(ministry.id),
  ).map((ministry) => ministry.id);
  const overBudgetPartyIds = save.parties
    .filter((party) => (used[party.partyId] ?? 0) > party.entitlement)
    .map((party) => party.partyId);
  const partiesWithoutMinistry = save.parties
    .filter((party) => party.entitlement > 0)
    .filter((party) => !save.assignments.some((item) => item.partyId === party.partyId && item.ministryId < DEPUTY_ID_BASE))
    .map((party) => party.partyId);
  const overDeputyRoomPartyIds = save.parties
    .filter((party) => save.assignments.filter((item) => item.partyId === party.partyId && item.ministryId >= DEPUTY_ID_BASE).length > partyDeputyRoom(party, profile.totalMinisterPoints, profile.deputyCount))
    .map((party) => party.partyId);
  const unmetPromisePartyIds = save.parties
    .filter((party) => {
      if (!party.negotiated) return false;
      const mine = save.assignments.filter((item) => item.partyId === party.partyId);
      return (
        mine.filter((item) => item.ministryId < DEPUTY_ID_BASE).length < party.negotiated.ministers ||
        mine.filter((item) => item.ministryId >= DEPUTY_ID_BASE).length < party.negotiated.deputies
      );
    })
    .map((party) => party.partyId);
  const ministriesToPick = Math.max(0, cabinetRequirement(save).ministers - profile.ministerPosts.length);
  const overDeputyLimit = save.assignments.filter((item) => item.partyId && item.ministryId >= DEPUTY_ID_BASE).length > profile.deputyCount;
  return {
    ministriesToPick,
    overDeputyLimit,
    ok:
      !ministriesToPick &&
      !overDeputyLimit &&
      !unassignedMinistryIds.length &&
      !overBudgetPartyIds.length &&
      !partiesWithoutMinistry.length &&
      !overDeputyRoomPartyIds.length &&
      !unmetPromisePartyIds.length,
    unmetPromisePartyIds,
    unassignedMinistryIds,
    overBudgetPartyIds,
    partiesWithoutMinistry,
    overDeputyRoomPartyIds,
  };
}

export function saveAssemblyCabinet(save: AssemblyCabinetSave): AssemblyCabinetSave {
  const next = { ...save, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined")
    window.localStorage.setItem(ASSEMBLY_CABINET_SAVE_KEY, JSON.stringify(next));
  return next;
}

/** The saved cabinet, only if it belongs to this game and this ruling group. */
export function loadAssemblyCabinet(gameId: string, groupName: string): AssemblyCabinetSave | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ASSEMBLY_CABINET_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AssemblyCabinetSave;
    if (parsed.schemaVersion !== 3 || parsed.gameId !== gameId || parsed.groupName !== groupName)
      return null;
    if (!Array.isArray(parsed.parties) || !Array.isArray(parsed.assignments)) return null;
    return { ...parsed, deputyChiefMinisterPartyId: parsed.deputyChiefMinisterPartyId ?? null, deputyCmDecided: parsed.deputyCmDecided ?? true };
  } catch {
    return null;
  }
}

export function deleteAssemblyCabinet(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(ASSEMBLY_CABINET_SAVE_KEY);
}
