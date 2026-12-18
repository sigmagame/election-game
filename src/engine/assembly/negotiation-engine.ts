import { nextFrontName } from "@/lib/front-names";
import type { AssemblyGameSave } from "@/engine/assembly/game-engine";
import { DEPUTY_CM_POINTS, DEPUTY_COUNT, DEPUTY_POINTS, MINISTER_COUNT, MINISTER_POINTS, ministryProfile, parseStatePosts } from "@/engine/assembly/cabinet-engine";
import type { AssemblyVotingSave } from "@/engine/assembly/voting-engine";
import type { AssemblyGameAlliance, SeatContestantAllocation } from "@/types/assembly/game";
import type { AssemblyBaseResult as VotingConstituencyResult } from "@/types/assembly/voting";

export const NEGOTIATION_DAYS = 14;
/** If nobody has 272 seats after the 14 days, talks continue for one more week. */
export const NEGOTIATION_EXTENSION_DAYS = 7;
export const NEGOTIATION_TOTAL_DAYS = NEGOTIATION_DAYS + NEGOTIATION_EXTENSION_DAYS;
export const NEGOTIATION_ROUNDS_PER_PARTY = 5;
export const MAJORITY_MARK = 272;

export type NegotiationElectionKind = "LOK_SABHA" | "ASSEMBLY";
export const ASSEMBLY_NEGOTIATION_SAVE_KEY = "indian-election-simulator:assembly-negotiation";
export const ASSEMBLY_NEGOTIATION_DAYS = 7;
export const ASSEMBLY_NEGOTIATION_EXTENSION_DAYS = 3;

/** Everything that differs between a Lok Sabha and a State Assembly negotiation. */
export interface NegotiationRules {
  kind: NegotiationElectionKind;
  /** Seats needed to govern. */
  majority: number;
  days: number;
  extensionDays: number;
  totalDays: number;
  totalSeats: number;
  /** "Prime Minister" for Lok Sabha, "Chief Minister" for an Assembly. */
  headTitle: string;
  /** State only: the legal ceiling on ministers, and the posts this cabinet really has inside it. */
  ministryCap?: number;
  ministryCapRule?: string;
  maxMinisters?: number;
  maxDeputies?: number;
  deputyTitle: string;
  /** Points to share between governing parties (the cabinet's ministry points). */
  portfolioPoints: number;
  /** The state, for judging party relationships in an Assembly election. */
  region?: string;
}

export function assemblyNegotiationRules(
  totalSeats: number,
  state: string,
  portfolioPoints: number,
): NegotiationRules {
  const profile = ministryProfile(totalSeats, state);
  return {
    kind: "ASSEMBLY",
    majority: Math.floor(totalSeats / 2) + 1,
    days: ASSEMBLY_NEGOTIATION_DAYS,
    extensionDays: ASSEMBLY_NEGOTIATION_EXTENSION_DAYS,
    totalDays: ASSEMBLY_NEGOTIATION_DAYS + ASSEMBLY_NEGOTIATION_EXTENSION_DAYS,
    totalSeats,
    headTitle: "Chief Minister",
    deputyTitle: "Deputy Chief Minister",
    portfolioPoints: portfolioPoints > 0 ? portfolioPoints : profile.totalPointsWithDeputies,
    region: state,
    ministryCap: profile.cap,
    ministryCapRule: profile.rule,
    maxMinisters: profile.ministerCount,
    maxDeputies: profile.deputyCount,
  };
}

function defaultRules(_kind?: NegotiationElectionKind): NegotiationRules {
  return assemblyNegotiationRules(234, "", 0);
}
/** The rules a save or overview plays by (Lok Sabha unless it says otherwise). */
function rulesOf(save: { kind?: NegotiationElectionKind }, overview?: NegotiationOverview): NegotiationRules {
  return overview?.rules ?? defaultRules(save.kind);
}
/** A Lok Sabha seat threshold, scaled to the size of this house. */
function scaledSeats(seats: number, overview: NegotiationOverview): number {
  return Math.max(1, Math.round((seats * overview.rules.majority) / MAJORITY_MARK));
}
function relationContext(rules: NegotiationRules) {
  return rules.kind === "ASSEMBLY"
    ? { electionType: "ASSEMBLY" as const, region: rules.region, activateConditionalRules: true }
    : { electionType: "LOK_SABHA" as const, activateConditionalRules: true };
}

export type NegotiationScenario =
  | "PLAYER_NATIONAL_ALLIANCE_CONVENER"
  | "PLAYER_INDEPENDENT"
  | "PLAYER_CUSTOM_FRONT_LEADER"
  | "NO_NEGOTIATION_REQUIRED";
export interface NegotiationBloc {
  id: string;
  name: string;
  partyIds: string[];
  seats: number;
  isPlayerBloc: boolean;
  /** Incoming offers only: false when the player cannot formally join, so the bloc asks for outside support only. */
  joinable?: boolean;
  /** The bloc's convener, for judging whether it would welcome a party. */
  convenerPartyId?: string;
}
export interface NegotiationParty {
  partyId: string;
  seats: number;
  allianceId: string;
  allianceName: string;
}
export interface NegotiationOverview {
  scenario: NegotiationScenario;
  triggerNegotiations: boolean;
  majorityMark: number;
  rules: NegotiationRules;
  partyRows: NegotiationParty[];
  blocs: NegotiationBloc[];
  playerPartySeats: number;
  playerPartyId: string;
  playerBlocName: string;
  largestPartyId: string;
  largestPartySeats: number;
  largestBlocName: string;
  largestBlocSeats: number;
  /**
   * Who coordinated each pre-poll bloc (keyed by bloc id), fixed for the game: BJP for NDA, INC for the
   * INDIA Alliance, CPM for the Left Front, the player for a front the player built, and otherwise the
   * member with the greatest national strength. A convener keeps the role whatever its seats.
   */
  conveners: Record<string, string>;
  /**
   * The party that takes the Prime Minister's post if the bloc governs, keyed by bloc id: BJP for NDA and
   * INC for INDIA whatever their seats, otherwise the pre-poll member with the most seats. A party that
   * joins after the election can never claim it.
   */
  primeMinisters: Record<string, string>;
}

/** What the overview needs to know about a game, whichever kind of election it is. */
export interface NegotiationGameSource {
  gameId: string;
  playerPartyId: string;
  alliance: AssemblyGameAlliance;
  constituencies: Array<{ constituencyId: string; allocations: SeatContestantAllocation[] }>;
}

/** The overview for a State Assembly election, once every seat has been declared. */
export function buildAssemblyNegotiationOverview(
  game: AssemblyGameSave,
  voting: AssemblyVotingSave,
  portfolioPoints: number,
): NegotiationOverview {
  if (voting.gameId !== game.gameId || voting.results.length !== game.totalConstituencies)
    throw new Error("Negotiations unlock only after every constituency result is declared.");
  const source: NegotiationGameSource = {
    gameId: game.gameId,
    playerPartyId: game.playerPartyId,
    alliance: game.alliance,
    constituencies: game.constituencies.map((seat) => ({
      constituencyId: seat.id,
      allocations: seat.allocations,
    })),
  };
  return buildOverviewFrom(
    source,
    voting.results,
    assemblyNegotiationRules(game.totalConstituencies, game.state, portfolioPoints),
  );
}

function buildOverviewFrom(
  game: NegotiationGameSource,
  results: VotingConstituencyResult[],
  rules: NegotiationRules,
): NegotiationOverview {
  const partySeats: Record<string, number> = {};
  const partyBloc: Record<string, { id: string; name: string }> = {};
  const blocSeats: Record<string, number> = {};
  const blocMembers: Record<string, Set<string>> = {};
  // A party can sit in different groups in different states. It is treated as a member of the group
  // under which it won the most seats, so one party is never counted in two blocs.
  const seatsByGroup: Record<
    string,
    Record<string, { id: string; name: string; seats: number }>
  > = {};
  const playerIndependent =
    game.alliance.type === "INDEPENDENT" || game.alliance.name === "Independent";
  {
    for (const result of results) {
      const winner = result.winnerPartyId;
      partySeats[winner] = (partySeats[winner] ?? 0) + 1;
      const constituency = game.constituencies.find(
        (c) => c.constituencyId === result.constituencyId,
      );
      const allocation = constituency?.allocations.find((a) => a.partyId === winner);
      // A player who chose to run independently stands alone, whatever group the seat was listed under.
      const name =
        playerIndependent && winner === game.playerPartyId
          ? "Independent"
          : allocation?.allianceName || "Independent";
      const id = name === "Independent" ? `PARTY:${winner}` : `BLOC:${name}`;
      const groups = (seatsByGroup[winner] ??= {});
      (groups[id] ??= { id, name: name === "Independent" ? winner : name, seats: 0 }).seats += 1;
    }
  }
  for (const [partyId, groups] of Object.entries(seatsByGroup)) {
    const best = Object.values(groups).sort(
      (a, b) => b.seats - a.seats || a.id.localeCompare(b.id),
    )[0];
    partyBloc[partyId] = { id: best.id, name: best.name };
    blocSeats[best.id] = (blocSeats[best.id] ?? 0) + partySeats[partyId];
    (blocMembers[best.id] ??= new Set()).add(partyId);
  }
  const partyRows = Object.entries(partySeats)
    .map(([partyId, seats]) => ({
      partyId,
      seats,
      allianceId: partyBloc[partyId]?.id ?? `PARTY:${partyId}`,
      allianceName: partyBloc[partyId]?.name ?? partyId,
    }))
    .sort((a, b) => b.seats - a.seats);
  const blocs = Object.entries(blocSeats)
    .map(([id, seats]) => ({
      id,
      name: id.startsWith("PARTY:")
        ? id.slice(6)
        : (partyBloc[[...(blocMembers[id] ?? [])][0]]?.name ?? id),
      partyIds: [...(blocMembers[id] ?? [])],
      seats,
      isPlayerBloc: (blocMembers[id] ?? new Set()).has(game.playerPartyId),
    }))
    .sort((a, b) => b.seats - a.seats);
  const nationalStrength = (partyId: string) =>
    Object.values(strengthData.regions as Record<string, Record<string, number>>).reduce(
      (sum, region) => sum + (region[partyId] ?? 0),
      0,
    );
  const contested: Record<string, Set<string>> = {};
  for (const constituency of game.constituencies)
    for (const allocation of constituency.allocations)
      if (allocation.allianceName)
        (contested[allocation.allianceName] ??= new Set()).add(allocation.partyId);
  const conveners: Record<string, string> = {};
  const primeMinisters: Record<string, string> = {};
  for (const [id, members] of Object.entries(blocMembers)) {
    const name = partyBloc[[...members][0]]?.name ?? id;
    const founders = new Set([
      ...members,
      ...(id.startsWith("BLOC:") ? (contested[name] ?? []) : []),
    ]);
    const fixed =
      name === "NDA"
        ? "BJP"
        : name === "INDIA Alliance" || name === "INDIA"
          ? "INC"
          : name === "Left Front"
            ? "CPM"
            : "";
    const strongest = [...founders].sort(
      (a, b) => nationalStrength(b) - nationalStrength(a) || a.localeCompare(b),
    )[0];
    conveners[id] = fixed && founders.has(fixed) ? fixed : strongest;
    const present = [...members].sort(
      (a, b) => (partySeats[b] ?? 0) - (partySeats[a] ?? 0) || a.localeCompare(b),
    );
    primeMinisters[id] =
      (name === "NDA" || name === "INDIA Alliance" || name === "INDIA") && members.has(fixed)
        ? fixed
        : present[0];
  }
  if (game.alliance.type === "CUSTOM" && partyBloc[game.playerPartyId])
    conveners[partyBloc[game.playerPartyId].id] = game.playerPartyId;
  const playerPartySeats = partySeats[game.playerPartyId] ?? 0;
  const playerBloc = partyBloc[game.playerPartyId];
  const playerBlocData = blocs.find((b) => b.id === playerBloc?.id);
  const largestParty = partyRows[0] ?? { partyId: "", seats: 0 };
  const largestBloc = blocs[0] ?? { name: "", seats: 0 };
  const triggerNegotiations =
    !partyRows.some((p) => p.seats >= rules.majority) &&
    !blocs.some((b) => b.seats >= rules.majority);
  const scenario: NegotiationScenario = triggerNegotiations
    ? classifyPlayerScenario(game, playerBloc?.name)
    : "NO_NEGOTIATION_REQUIRED";
  return {
    scenario,
    triggerNegotiations,
    majorityMark: rules.majority,
    rules,
    partyRows,
    blocs,
    playerPartySeats,
    playerPartyId: game.playerPartyId,
    playerBlocName: playerBlocData?.name ?? game.playerPartyId,
    largestPartyId: largestParty.partyId,
    largestPartySeats: largestParty.seats,
    largestBlocName: largestBloc.name,
    largestBlocSeats: largestBloc.seats,
    conveners,
    primeMinisters,
  };
}

/**
 * How the player entered the election decides who starts the talks after a hung result:
 *  - a party that contested on its own does NOT go looking for partners; alliances and fronts approach it;
 *  - the convener of a national alliance or the leader of a custom front approaches other parties.
 * A solo player's group is named "Independent – <Party>" (BJP and INC keep "NDA" / "INDIA Alliance"), so the
 * player's alliance type is checked first rather than guessing from the group name.
 */
export function classifyPlayerScenario(
  game: Pick<NegotiationGameSource, "alliance" | "playerPartyId">,
  playerBlocName?: string,
): Exclude<NegotiationScenario, "NO_NEGOTIATION_REQUIRED"> {
  const soloGroup =
    playerBlocName === game.playerPartyId ||
    playerBlocName === "Independent" ||
    Boolean(playerBlocName?.startsWith("Independent –"));
  if (game.alliance.type === "INDEPENDENT" || game.alliance.name === "Independent" || soloGroup)
    return "PLAYER_INDEPENDENT";
  if (game.alliance.type === "CUSTOM") return "PLAYER_CUSTOM_FRONT_LEADER";
  if (game.alliance.type === "PREDEFINED") return "PLAYER_NATIONAL_ALLIANCE_CONVENER";
  return playerBlocName && !["NDA", "INDIA", "INDIA Alliance"].includes(playerBlocName)
    ? "PLAYER_CUSTOM_FRONT_LEADER"
    : "PLAYER_NATIONAL_ALLIANCE_CONVENER";
}

// Milestone 2: compatibility-gated, persisted negotiation rounds.
import partiesData from "@/data/parties.json";
import strengthData from "@/data/party-strength-by-region.json";
import { getPoliticalRelationship } from "@/engine/shared/alliance-engine";
import { hashSeed, randomFor } from "@/engine/shared/vote-math";
import type { PoliticalRelationship } from "@/types/shared/alliance";
import { getPartyFootholdRegions, normalizeElectionRegion } from "@/engine/assembly/election-field";

export type NegotiationArrangement = "JOIN" | "OUTSIDE_SUPPORT";
export type NegotiationOfferStatus =
  | "OFFERED"
  | "COUNTERED"
  | "ACCEPTED"
  | "REJECTED"
  | "EXHAUSTED";
export interface NegotiationOffer {
  id: string;
  targetBlocId: string;
  targetName: string;
  targetPartyIds: string[];
  arrangement: NegotiationArrangement;
  round: number;
  status: NegotiationOfferStatus;
  terms: string;
  counterTerms?: string;
  responseNote?: string;
  /** True once the agreement has taken effect on the tally (so it is applied only once). */
  committed?: boolean;
  /**
   * Lok Sabha: the player asked this alliance for posts (or offered outside support), so the offer moves the
   * player's party, the way an offer an alliance sent the player does.
   */
  playerAsks?: boolean;
  /** Points the other side will concede at most (playerAsks offers). */
  ceilingPoints?: number;
  /** Points a party asked for when it approached the player (REQUEST- offers). */
  askedPoints?: number;
  /** Points a single party needed to join the player's bloc (Lok Sabha), fixed when the offer was made. */
  joinPrice?: number;
  /** A party with up to three seats: its seats, and whether its seats decide whether the bloc governs. */
  tiny?: { seats: number; pivotal: boolean };
  createdAt: string;
  updatedAt: string;
}
export interface NegotiationSave {
  schemaVersion: 1;
  gameId: string;
  /** Which kind of election the talks belong to (Lok Sabha when absent). */
  kind?: NegotiationElectionKind;
  day: number;
  offers: NegotiationOffer[];
  completed: boolean;
  winningBlocId?: string;
  /** Parties that formally joined a bloc (committed when the player advances the day). */
  partyAssignments?: Record<string, { id: string; name: string }>;
  /**
   * Names the player (or a merger) gave to coalitions, by bloc id. Shown instead of the name the
   * bloc started with.
   */
  blocNames?: Record<string, string>;
  /**
   * Parties backing a bloc from outside (committed when the player advances the day). Their seats
   * count toward that bloc's majority, but they hold no ministries and no longer count for the
   * bloc they came from.
   */
  outsideSupport?: Record<string, { blocId: string; blocName: string; offerId: string }>;
  majoritySnapshot?: {
    id: string;
    name: string;
    /** Members plus outside supporters. */
    seats: number;
    /** Formal members only: the parties that share ministries. */
    parties: Array<{ partyId: string; seats: number }>;
    memberSeats?: number;
    outsideSupporters?: NegotiationOutsideSupporter[];
    convenerPartyId?: string;
    primeMinisterPartyId?: string;
    /** True when no bloc reached 272 and the largest one was asked to govern anyway. */
    minority?: boolean;
  };
  /** How the talks ended; set once they are closed. */
  outcome?: NegotiationOutcome;
  /** The player's front's vote in other blocs' floor tests, by the tested bloc's id. */
  floorVotes?: Record<string, FloorVote>;
  /** A floor test is waiting for the player to decide how their front votes. */
  pendingFloorVote?: { blocId: string; blocName: string; stage: "DEADLINE" | "MAJORITY" | "OUTRIGHT" };
  /** Lok Sabha: the first parties have already approached the player as leader of a bloc. */
  requestsSeeded?: boolean;
  /** What the other blocs and parties did each day (the AI negotiates too), newest last. */
  events?: NegotiationEvent[];
  updatedAt: string;
}

export type NegotiationOutcomeKind =
  | "MAJORITY"
  | "FLOOR_TEST_MAJORITY"
  | "MINORITY_GOVERNMENT"
  | "HUNG_PARLIAMENT";

export type FloorVote = "FOR" | "AGAINST" | "ABSTAIN";

/** One vote of confidence on the floor of the House. */
export interface FloorTestRecord {
  blocId: string;
  blocName: string;
  /** The bloc's own seats, including its formal outside supporters. */
  blocSeats: number;
  forSeats: number;
  againstSeats: number;
  abstainSeats: number;
  /** Members voting for or against. Abstainers and absentees are left out, as in the real House (Articles 100 and 189). */
  /** Members away on the day. They are in neither For nor Against, so the majority needed shrinks with them. */
  absentSeats?: number;
  /** Seats on the For side, absent members included: what the government really holds. */
  forOwnedSeats?: number;
  absentees?: Array<{ partyId: string; seats: number }>;
  /** A rival bloc that was close enough to the government to whip its members in. */
  whippedBloc?: string;
  votesCast?: number;
  /** A simple majority of the members present and voting: more than half of `votesCast`. */
  needed?: number;
  /** Votes were level: the Speaker's casting vote decides, and by convention keeps the status quo (against the motion). */
  tie?: boolean;
  passed: boolean;
  votes: Array<{ partyId: string; seats: number; vote: FloorVote; /** An outside supporter that broke ranks. */ outsideDefector?: boolean }>;
  /** The bloc's own members and formal outside supporters, who all vote for it. Not part of `votes`. */
  supporters?: Array<{ partyId: string; seats: number; vote: FloorVote }>;
  /** Who sits with whom on the floor: each alliance, front or lone party and its parties. The tested bloc is first. */
  groups?: Array<{ id: string; name: string; partyIds: string[] }>;
  /** Set when the player's own front voted in this floor test (it leads a front other than N.D.A or I.N.D.I.A). */
  playerFront?: { name: string; partyIds: string[]; vote: FloorVote };
}

export interface NegotiationOutcome {
  kind: NegotiationOutcomeKind;
  floorTests: FloorTestRecord[];
  /** Who sits where in the House once the government is formed. */
  house?: HouseSeating;
}

/** NEUTRAL: parties that abstained in the floor test. They sit between the opposition and the outside support. */
export type HouseSide = "GOVERNMENT" | "OUTSIDE" | "NEUTRAL" | "OPPOSITION" | "OTHERS";

/** The House as it sits: government and its outside supporters on the right, the main opposition on the left. */
export interface HouseSeating {
  total: number;
  majority: number;
  playerPartyId: string;
  governmentName: string;
  governmentSeats: number;
  /** The party of the Chief Minister or Prime Minister, who leads the House. */
  headPartyId?: string;
  /** The government party that was offered the Deputy Prime Minister / Deputy Chief Minister post in negotiation, if any. */
  deputyPartyId?: string;
  blocs: Array<{
    id: string;
    name: string;
    side: HouseSide;
    parties: Array<{ partyId: string; seats: number; /** Members away on the day of the floor test. */ absent?: number }>;
  }>;
}

export type NegotiationEventKind = "APPROACH" | "JOIN" | "OUTSIDE" | "DECLINE" | "PLAYER" | "INFO";

export interface NegotiationEvent {
  day: number;
  text: string;
  /** Running number, assigned when the save is stored, so a page can tell which events are new. */
  seq?: number;
  kind?: NegotiationEventKind;
  /** The change this event makes to the tally, so a page can replay the day one step at a time. */
  move?: { partyId: string; blocId: string; blocName: string; arrangement: NegotiationArrangement };
}

export interface NegotiationOutsideSupporter {
  partyId: string;
  seats: number;
}
export interface NegotiationTallyBloc {
  id: string;
  name: string;
  /** Members plus outside supporters: the number that counts toward the 272-seat majority. */
  seats: number;
  memberSeats: number;
  outsideSupportSeats: number;
  /** Formal members of the bloc. */
  parties: Array<{ partyId: string; seats: number }>;
  outsideSupporters: NegotiationOutsideSupporter[];
  isPlayerBloc: boolean;
  /** True when the player's own party backs this bloc from outside. */
  playerSupports: boolean;
  /** Who coordinates the bloc's talks: its fixed convener, or the player once the player leads the bloc. */
  convenerPartyId: string;
  /** The party that would take the Prime Minister's post. */
  primeMinisterPartyId: string;
}

function negotiationKey(kind?: NegotiationElectionKind): string {
  return ASSEMBLY_NEGOTIATION_SAVE_KEY;
}

export function loadNegotiationSave(
  gameId: string,
  kind: NegotiationElectionKind = "ASSEMBLY",
): NegotiationSave {
  if (typeof window === "undefined") return emptyNegotiationSave(gameId, kind);
  try {
    const raw = window.localStorage.getItem(negotiationKey(kind));
    if (!raw) return emptyNegotiationSave(gameId, kind);
    const parsed = JSON.parse(raw) as Partial<NegotiationSave>;
    if (parsed.gameId !== gameId || !Array.isArray(parsed.offers))
      return emptyNegotiationSave(gameId, kind);
    return {
      schemaVersion: 1,
      gameId,
      ...(kind === "ASSEMBLY" ? { kind } : {}),
      day: Math.min(defaultRules(kind).totalDays, Math.max(1, parsed.day ?? 1)),
      offers: parsed.offers,
      completed: Boolean(parsed.completed),
      winningBlocId: parsed.winningBlocId,
      partyAssignments: parsed.partyAssignments ?? {},
      blocNames: parsed.blocNames ?? {},
      outsideSupport: parsed.outsideSupport ?? {},
      majoritySnapshot: parsed.majoritySnapshot,
      events: parsed.events ?? [],
      outcome: parsed.outcome,
      requestsSeeded: parsed.requestsSeeded,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return emptyNegotiationSave(gameId, kind);
  }
}
function emptyNegotiationSave(gameId: string, kind: NegotiationElectionKind = "ASSEMBLY"): NegotiationSave {
  return {
    schemaVersion: 1,
    gameId,
    ...(kind === "ASSEMBLY" ? { kind } : {}),
    day: 1,
    offers: [],
    completed: false,
    updatedAt: new Date().toISOString(),
  };
}
function persistNegotiationSave(save: NegotiationSave): NegotiationSave {
  let seq = Math.max(0, ...(save.events ?? []).map((event) => event.seq ?? 0));
  const events = (save.events ?? []).map((event) =>
    event.seq ? event : { ...event, seq: (seq += 1) },
  );
  const next = { ...save, events, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined")
    window.localStorage.setItem(negotiationKey(save.kind), JSON.stringify(next));
  return next;
}

/** A bloc is compatible only if every cross-bloc party pair is compatible. */
export function checkNegotiationCompatibility(
  playerPartyIds: string[],
  targetPartyIds: string[],
  rules: NegotiationRules = defaultRules(),
): { compatible: boolean; blockedPairs: string[] } {
  const blockedPairs: string[] = [];
  for (const a of playerPartyIds)
    for (const b of targetPartyIds) {
      const regionsA = getPartyFootholdRegions(a);
      const regionsB = getPartyFootholdRegions(b);
      const shared = regionsA.filter((region) =>
        regionsB.some(
          (other) => normalizeElectionRegion(other) === normalizeElectionRegion(region),
        ),
      );
      const contexts =
        rules.kind === "ASSEMBLY"
          ? [relationContext(rules)]
          : [
              relationContext(rules),
              ...shared.map((region) => ({
                electionType: "LOK_SABHA" as const,
                region,
                activateConditionalRules: true,
              })),
            ];
      const blocked = contexts.some((context) => {
        const relationship = getPoliticalRelationship(a, b, context);
        return (
          relationship.relationship === "STRONG_RIVAL" || relationship.relationship === "RIVAL"
        );
      });
      if (blocked) blockedPairs.push(`${a} ↔ ${b}`);
    }
  return { compatible: blockedPairs.length === 0, blockedPairs };
}

export function getCompatibleNegotiationBlocs(overview: NegotiationOverview): NegotiationBloc[] {
  const playerBloc = overview.blocs.find((bloc) => bloc.isPlayerBloc);
  if (!playerBloc) return [];
  return overview.blocs.filter(
    (bloc) =>
      !bloc.isPlayerBloc &&
      bloc.seats < overview.rules.majority &&
      checkNegotiationCompatibility(playerBloc.partyIds, bloc.partyIds, overview.rules).compatible,
  );
}

/**
 * Individual winning parties the player may negotiate with: parties outside the player's CURRENT
 * bloc that are compatible with every current member. Pass the negotiation save so the list follows
 * the bloc as parties join it. Outside supporters are not members and do not restrict the list.
 */
export function getCompatibleNegotiationPartyTargets(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): NegotiationBloc[] {
  const playerBloc = getNegotiationBlocTally(overview, save).find((bloc) => bloc.isPlayerBloc);
  if (!playerBloc) return [];
  const memberIds = playerBloc.parties.map((party) => party.partyId);
  return overview.partyRows
    .filter((row) => !memberIds.includes(row.partyId))
    .filter((row) => checkNegotiationCompatibility(memberIds, [row.partyId], overview.rules).compatible)
    .map((row) => ({
      id: `PARTY:${row.partyId}`,
      name: row.partyId,
      partyIds: [row.partyId],
      seats: row.seats,
      isPlayerBloc: false,
    }));
}

/**
 * Alliances, fronts and coalitions the player may propose a merger to: every bloc of two or more parties
 * outside the player's current bloc whose members all get along with the player's members.
 */
export function getCompatibleNegotiationAllianceTargets(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): NegotiationBloc[] {
  const tally = getNegotiationBlocTally(overview, save);
  const playerBloc = tally.find((bloc) => bloc.isPlayerBloc);
  if (!playerBloc) return [];
  const memberIds = playerBloc.parties.map((party) => party.partyId);
  return tally
    .filter(
      (bloc) =>
        !bloc.isPlayerBloc &&
        bloc.parties.length > 1 &&
        bloc.seats < overview.rules.majority &&
        checkNegotiationCompatibility(
          memberIds,
          bloc.parties.map((party) => party.partyId),
          overview.rules,
        ).compatible,
    )
    .map((bloc) => ({
      id: bloc.id,
      name: bloc.name,
      partyIds: bloc.parties.map((party) => party.partyId),
      seats: bloc.seats,
      isPlayerBloc: false,
      convenerPartyId: bloc.convenerPartyId,
    }));
}

/**
 * Live seat tally for every bloc: formal members plus outside supporters.
 * A party that backs another bloc from outside stops counting for its own bloc, so a seat never
 * counts toward two governments.
 */
export function getNegotiationBlocTally(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): NegotiationTallyBloc[] {
  const assignments = save?.partyAssignments ?? {};
  const outsideSupport = save?.outsideSupport ?? {};
  const groups = new Map<
    string,
    Omit<NegotiationTallyBloc, "convenerPartyId" | "primeMinisterPartyId">
  >();
  const groupFor = (id: string, name: string) => {
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        name,
        seats: 0,
        memberSeats: 0,
        outsideSupportSeats: 0,
        parties: [],
        outsideSupporters: [],
        isPlayerBloc: false,
        playerSupports: false,
      };
      groups.set(id, group);
    }
    return group;
  };

  for (const row of overview.partyRows) {
    if (outsideSupport[row.partyId]) continue;
    const bloc = assignments[row.partyId] ?? { id: row.allianceId, name: row.allianceName };
    const group = groupFor(bloc.id, bloc.name);
    group.parties.push({ partyId: row.partyId, seats: row.seats });
    group.memberSeats += row.seats;
    if (row.partyId === overview.playerPartyId) group.isPlayerBloc = true;
  }
  for (const row of overview.partyRows) {
    const support = outsideSupport[row.partyId];
    if (!support) continue;
    const group = groupFor(support.blocId, support.blocName);
    group.outsideSupporters.push({ partyId: row.partyId, seats: row.seats });
    group.outsideSupportSeats += row.seats;
    if (row.partyId === overview.playerPartyId) group.playerSupports = true;
  }
  const rowOf = new Map(overview.partyRows.map((row) => [row.partyId, row]));
  const originId = rowOf.get(overview.playerPartyId)?.allianceId;
  const blocNames = save?.blocNames ?? {};
  return [...groups.values()]
    .map((group) => {
      const byName = (
        a: { partyId: string; seats: number },
        b: { partyId: string; seats: number },
      ) => b.seats - a.seats || a.partyId.localeCompare(b.partyId);
      // The player coordinates the talks of the bloc they lead (for an independent player, once they have joined one).
      const independent = overview.scenario === "PLAYER_INDEPENDENT";
      const playerLeads =
        group.isPlayerBloc && (independent ? group.parties.length > 1 : group.id === originId);
      // A coalition the independent player built from scratch gives its top post to the player's party.
      const playerBuilt = independent && group.isPlayerBloc && group.id === originId && group.parties.length > 1;
      const founders = group.parties.filter(
        (party) => rowOf.get(party.partyId)?.allianceId === group.id,
      );
      const planned = overview.primeMinisters[group.id];
      // In a state the Chief Minister's post goes to the largest member party, so a bigger party
      // joining a bloc takes it over from the bloc's original leader (a tie keeps the original
      // holder). The Union keeps its fixed rule: BJP for NDA, INC for INDIA, and no later joiner.
      const fallback =
        (founders.slice().sort(byName)[0] ?? group.parties.slice().sort(byName)[0])?.partyId ?? "";
      const holder = group.parties.some((party) => party.partyId === planned) ? planned : fallback;
      const topSeats = Math.max(0, ...group.parties.map((party) => party.seats));
      const holderSeats = group.parties.find((party) => party.partyId === holder)?.seats ?? 0;
      const primeMinisterPartyId = playerBuilt
        ? overview.playerPartyId
        : overview.rules.kind !== "ASSEMBLY" || holderSeats >= topSeats
        ? holder
        : (group.parties.slice().sort((a, b) => b.seats - a.seats || byName(a, b))[0]?.partyId ?? holder);
      return {
        ...group,
        name: blocNames[group.id] ?? group.name,
        seats: group.memberSeats + group.outsideSupportSeats,
        convenerPartyId: playerLeads
          ? overview.playerPartyId
          : (overview.conveners[group.id] ?? group.parties.slice().sort(byName)[0]?.partyId ?? ""),
        primeMinisterPartyId,
      };
    })
    .sort((a, b) => b.seats - a.seats);
}

export function createNegotiationOffer(
  save: NegotiationSave,
  bloc: NegotiationBloc,
  arrangement: NegotiationArrangement,
  terms: string,
): NegotiationSave {
  if (save.completed) throw new Error("Negotiations are already closed.");
  if (save.day > rulesOf(save).totalDays) throw new Error("The negotiation deadline has expired.");
  const existing = save.offers.filter((offer) => offer.targetBlocId === bloc.id);
  if (existing.length >= NEGOTIATION_ROUNDS_PER_PARTY)
    throw new Error("This party/front has used all five negotiation chances.");
  if (!terms.trim()) throw new Error("Enter the proposed negotiation terms.");
  const now = new Date().toISOString();
  const offer: NegotiationOffer = {
    id: `${bloc.id}-${existing.length + 1}-${Date.now()}`,
    targetBlocId: bloc.id,
    targetName: bloc.name,
    targetPartyIds: [...bloc.partyIds],
    arrangement,
    round: existing.length + 1,
    status: "OFFERED",
    terms: terms.trim(),
    createdAt: now,
    updatedAt: now,
  };
  return persistNegotiationSave({ ...save, offers: [...save.offers, offer] });
}

/**
 * The player's answer to an open offer, plus the AI's reply to a counter-offer.
 *  - Offers the player sent: the party wants at least 10 points of ministries to join.
 *  - Offers a bloc sent the player (id "INCOMING-…"): the player asks for a bigger package and the bloc
 *    agrees up to a ceiling above what it first offered, otherwise it answers with that ceiling.
 * Outside support carries no ministries, so it can only be accepted or rejected.
 * Accepting one incoming proposal withdraws the others: a party can back only one government.
 */
export function respondToNegotiationOffer(
  save: NegotiationSave,
  offerId: string,
  action: "ACCEPT" | "REJECT" | "COUNTER",
  counterTerms = "",
  overview?: NegotiationOverview,
): NegotiationSave {
  if (save.completed) throw new Error("Negotiations are already closed.");
  const index = save.offers.findIndex((offer) => offer.id === offerId);
  if (index < 0) throw new Error("Negotiation offer not found.");
  const offer = save.offers[index];
  if (offer.status === "ACCEPTED" || offer.status === "REJECTED" || offer.status === "EXHAUSTED")
    throw new Error("This negotiation is already closed.");
  const incoming = movesPlayer(offer);
  const request = isRequest(offer);
  const offers = [...save.offers];
  const now = new Date().toISOString();
  if (action === "ACCEPT") {
    offers[index] = {
      ...offer,
      terms: offer.counterTerms ?? offer.terms,
      status: "ACCEPTED",
      responseNote: offer.counterTerms
        ? "The player accepted the party’s counter-offer."
        : "Agreement accepted by the player.",
      updatedAt: now,
    };
    if (incoming) {
      offers.forEach((other, i) => {
        if (i !== index && movesPlayer(other) && (other.status === "OFFERED" || other.status === "COUNTERED")) {
          offers[i] = {
            ...other,
            status: "REJECTED",
            responseNote: `${other.targetName} withdrew its proposal after you accepted another one.`,
            updatedAt: now,
          };
        }
      });
    }
  } else if (action === "REJECT")
    offers[index] = {
      ...offer,
      status: "REJECTED",
      responseNote: "Offer rejected by the player.",
      updatedAt: now,
    };
  else {
    if (offer.arrangement === "OUTSIDE_SUPPORT")
      throw new Error(
        "Outside support carries no ministries, so there is nothing to counter. Accept or reject it.",
      );
    if (!counterTerms.trim()) throw new Error("Enter your counter-offer terms.");
    if (offer.round >= NEGOTIATION_ROUNDS_PER_PARTY)
      offers[index] = {
        ...offer,
        status: "EXHAUSTED",
        counterTerms: counterTerms.trim(),
        responseNote: "Maximum five negotiation chances reached; no further round is available.",
        updatedAt: now,
      };
    else if (request) {
      if (offer.tiny && !withinTinyLimit(counterTerms, offer.tiny)) {
        const limit = tinyPostLimits(offer.tiny.seats).max;
        throw new Error(
          `${offer.targetName} has ${offer.tiny.seats} seat${offer.tiny.seats === 1 ? "" : "s"}, so it can be offered at most ${limit} post${limit === 1 ? "" : "s"}${rulesOf(save, overview).kind === "ASSEMBLY" ? " (Minister posts)" : offer.tiny.pivotal ? " (one of them a Big ministry)" : ", all Small ministries or lower"}, and not the ${rulesOf(save, overview).deputyTitle} post.`,
        );
      }
      const asked = offer.askedPoints ?? portfolioPoints(offer.terms);
      const floor = Math.ceil(asked * 0.8);
      const given = portfolioPoints(counterTerms);
      if (given >= floor) {
        offers[index] = {
          ...offer,
          terms: counterTerms.trim(),
          counterTerms: undefined,
          status: "ACCEPTED",
          responseNote: `${offer.targetName} accepted your package and will join when the day advances.`,
          updatedAt: now,
        };
      } else {
        const next = Math.min(asked, Math.max(floor, Math.round((given + asked) / 2)));
        offers[index] = {
          ...offer,
          round: offer.round + 1,
          status: "COUNTERED",
          counterTerms: portfolioPackageText(
            buildPortfolioPackage(next, rulesOf(save, overview).kind, rulesOf(save, overview)),
            false,
            rulesOf(save, overview).deputyTitle,
            save.kind,
          ),
          responseNote: `${offer.targetName} wants more than that, but will settle for ${next} points.`,
          updatedAt: now,
        };
      }
    } else if (incoming) {
      const asked = askedPoints(counterTerms, rulesOf(save, overview));
      const ceiling = incomingCeiling(offer, rulesOf(save, overview));
      if (asked <= ceiling && (!offer.tiny || withinTinyLimit(counterTerms, offer.tiny))) {
        offers[index] = {
          ...offer,
          terms: counterTerms.trim(),
          counterTerms: undefined,
          status: "ACCEPTED",
          responseNote: `${offer.targetName} agreed to your requested portfolio package.`,
          updatedAt: now,
        };
        offers.forEach((other, i) => {
          if (i !== index && movesPlayer(other) && (other.status === "OFFERED" || other.status === "COUNTERED")) {
            offers[i] = {
              ...other,
              status: "REJECTED",
              responseNote: `${other.targetName} withdrew its proposal after you accepted another one.`,
              updatedAt: now,
            };
          }
        });
      } else {
        offers[index] = {
          ...offer,
          round: offer.round + 1,
          status: "COUNTERED",
          counterTerms: portfolioPackageText(
            offer.tiny ? tinyBestPackage(offer.tiny.seats, offer.tiny.pivotal, rulesOf(save, overview).kind) : buildPortfolioPackage(ceiling, save.kind, rulesOf(save, overview)),
            false,
            rulesOf(save, overview).deputyTitle,
            save.kind,
          ),
          responseNote: `${offer.targetName} cannot meet that demand, but can improve its offer to ${ceiling} points.`,
          updatedAt: now,
        };
      }
    } else {
      const offeredPoints = portfolioPoints(counterTerms);
      const price = offer.joinPrice ?? joinAcceptancePoints(rulesOf(save, overview));
      if (offeredPoints >= satisfiedAt(price)) {
        offers[index] = {
          ...offer,
          terms: counterTerms.trim(),
          counterTerms: undefined,
          status: "ACCEPTED",
          responseNote: "The party accepted your revised portfolio package.",
          updatedAt: now,
        };
      } else {
        offers[index] = {
          ...offer,
          round: offer.round + 1,
          status: "COUNTERED",
          counterTerms: portfolioPackageText(
            price < joinAcceptancePoints(rulesOf(save, overview)) ? buildPortfolioPackage(price, save.kind, rulesOf(save, overview)) : aiCounterPackage(save.kind, rulesOf(save, overview)),
            false,
            rulesOf(save, overview).deputyTitle,
            save.kind,
          ),
          responseNote:
            "The party reviewed your revised package and has made another counter-offer.",
          updatedAt: now,
        };
      }
    }
  }
  const what = offer.arrangement === "JOIN" ? "offer to join" : "request for outside support";
  if (offers[index].status === "ACCEPTED" && offer.arrangement === "JOIN") {
    // Accepting must not promise more posts than the cabinet has: check this deal against the others.
    const others = offers.filter((_, i) => i !== index);
    const wanted = promisedPosts(offers[index].terms);
    const shortage = wanted ? postShortage(wanted, others, rulesOf(save, overview).kind, rulesOf(save, overview)) : null;
    if (shortage) throw new Error(shortage);
  }
  const after = offers[index];
  const events: NegotiationEvent[] = [...(save.events ?? [])];
  const say = (text: string, kind: NegotiationEventKind = "PLAYER") =>
    events.push({ day: save.day, kind, text });
  if (action === "ACCEPT")
    say(`You accepted ${offer.targetName}'s ${what}. It takes effect when the day advances.`);
  else if (action === "REJECT") say(`You rejected ${offer.targetName}'s ${what}.`);
  else if (after.status === "ACCEPTED")
    say(
      `You countered ${offer.targetName}, and it agreed to your package. It takes effect when the day advances.`,
    );
  else say(`You countered ${offer.targetName}: ${after.responseNote ?? "a new round of talks"}`);
  offers.forEach((other, i) => {
    if (i !== index && other.status === "REJECTED" && save.offers[i].status !== "REJECTED")
      say(`${other.targetName} withdrew its proposal after you accepted another one.`, "DECLINE");
  });
  return persistNegotiationSave({ ...save, offers, events: events.slice(-EVENT_LOG_LIMIT) });
}

/** The bloc a party currently belongs to, taking committed JOIN agreements into account. */
function currentBlocOf(
  overview: NegotiationOverview,
  assignments: NonNullable<NegotiationSave["partyAssignments"]>,
  partyId: string,
) {
  const assigned = assignments[partyId];
  if (assigned) return assigned;
  const row = overview.partyRows.find((item) => item.partyId === partyId);
  return row ? { id: row.allianceId, name: row.allianceName } : null;
}

/** NDA and INDIA keep their names (and their leadership) whenever another coalition joins them. */
function isFlagshipBloc(name: string): boolean {
  return name === "NDA" || name === "INDIA" || name === "INDIA Alliance";
}
const RESERVED_COALITION_NAMES = ["nda", "india", "india alliance"];

/** The name an independent player's coalition carries until the player names it. */
export function defaultCoalitionName(playerPartyId: string): string {
  return `${playerPartyId} Front`;
}

/**
 * Applies every accepted agreement to the seat tally, once each. JOIN means formal membership, OUTSIDE_SUPPORT
 * means the seats count toward the bloc's majority without membership or ministries.
 *  - A proposal to a single party brings that party into the player's current bloc.
 *  - A proposal to (or an offer from) a whole alliance, front or coalition merges the two blocs. The merged
 *    coalition keeps the name of the one with more seats, except that NDA and INDIA always keep theirs; with
 *    equal seats the player's coalition keeps its name. A party standing alone is not a coalition: it joins
 *    the other bloc. Whoever leads the surviving bloc leads the merged one.
 *  - Outside support never renames or merges anything: the supporters just back the bloc.
 */
function commitAcceptedAgreements(save: NegotiationSave, overview: NegotiationOverview) {
  const assignments = { ...(save.partyAssignments ?? {}) };
  const outsideSupport = { ...(save.outsideSupport ?? {}) };
  const blocNames = { ...(save.blocNames ?? {}) };
  const me = overview.playerPartyId;
  const rows = overview.partyRows;
  const originId = rows.find((row) => row.partyId === me)?.allianceId;
  const independent = overview.scenario === "PLAYER_INDEPENDENT";
  const blocOfRow = (row: (typeof rows)[number]) => assignments[row.partyId]?.id ?? row.allianceId;
  const membersOf = (id: string) =>
    rows.filter((row) => !outsideSupport[row.partyId] && blocOfRow(row) === id);
  const nameOfBloc = (id: string) => {
    if (blocNames[id]) return blocNames[id];
    const first = membersOf(id)[0];
    return first ? (assignments[first.partyId]?.name ?? first.allianceName) : id;
  };

  const applied = new Set<string>();
  for (const offer of save.offers) {
    if (offer.status !== "ACCEPTED" || offer.committed) continue;
    applied.add(offer.id);
    // An offer a bloc sent the player moves the player (and the coalition they lead) to that bloc. A
    // proposal the player sent brings the target into the player's current bloc.
    const incoming = movesPlayer(offer);
    const mine = currentBlocOf(overview, assignments, me);
    if (!mine) continue;

    if (offer.arrangement === "OUTSIDE_SUPPORT") {
      const movers = incoming ? [me] : offer.targetPartyIds;
      const destination = incoming
        ? currentBlocOf(overview, assignments, offer.targetPartyIds[0] ?? "")
        : mine;
      if (!destination) continue;
      const named = { id: destination.id, name: nameOfBloc(destination.id) };
      for (const partyId of movers)
        if (partyId && !assignments[partyId] && !outsideSupport[partyId])
          outsideSupport[partyId] = {
            blocId: named.id,
            blocName: named.name,
            offerId: offer.id,
          };
      continue;
    }

    // The player's coalition gets its default name the moment it stops being a single party.
    const nameMine = () => {
      if (independent && mine.id === originId && !blocNames[mine.id])
        blocNames[mine.id] = defaultCoalitionName(me);
      return nameOfBloc(mine.id);
    };

    // JOIN with one party: it comes over to the player's bloc.
    if (!incoming && offer.targetBlocId.startsWith("PARTY:")) {
      const movers = offer.targetPartyIds.filter((partyId) => partyId && !assignments[partyId]);
      if (!movers.length) continue;
      const named = { id: mine.id, name: nameMine() };
      for (const partyId of movers) {
        assignments[partyId] = named;
        delete outsideSupport[partyId]; // full membership supersedes outside support
      }
      continue;
    }

    // JOIN with a whole bloc: the two merge.
    const other = incoming
      ? currentBlocOf(overview, assignments, offer.targetPartyIds[0] ?? "")
      : { id: offer.targetBlocId, name: offer.targetName };
    if (!other || other.id === mine.id) continue;
    const mineIds = membersOf(mine.id);
    const otherIds = membersOf(other.id);
    if (!otherIds.length) continue;
    const mineBloc = { id: mine.id, name: nameOfBloc(mine.id) };
    const otherBloc = { id: other.id, name: nameOfBloc(other.id) };
    const sum = (list: typeof rows) => list.reduce((n, row) => n + row.seats, 0);
    let keepMine: boolean;
    if (isFlagshipBloc(mineBloc.name)) keepMine = true;
    else if (isFlagshipBloc(otherBloc.name)) keepMine = false;
    else if (mineIds.length === 1) keepMine = !incoming && otherIds.length === 1;
    else if (otherIds.length === 1) keepMine = true;
    else keepMine = sum(mineIds) >= sum(otherIds); // a tie goes to the player's coalition
    if (keepMine) mineBloc.name = nameMine();
    const winner = keepMine ? mineBloc : otherBloc;
    const loser = keepMine ? otherBloc : mineBloc;
    for (const row of membersOf(loser.id)) {
      assignments[row.partyId] = { id: winner.id, name: winner.name };
      delete outsideSupport[row.partyId];
    }
    // Parties backing the absorbed bloc from outside now back the merged one.
    for (const [partyId, support] of Object.entries(outsideSupport))
      if (support.blocId === loser.id)
        outsideSupport[partyId] = { ...support, blocId: winner.id, blocName: winner.name };
  }
  const committedOffers = save.offers.map((offer) =>
    applied.has(offer.id) ? { ...offer, committed: true } : offer,
  );
  return { assignments, outsideSupport, blocNames, offers: committedOffers };
}

export interface PartyPosition {
  partyId: string;
  seats: number;
  /** The alliance, front or party it sits in; "Independent" for a party standing alone. */
  group: string;
  status: "MEMBER" | "OUTSIDE_SUPPORT" | "INDEPENDENT";
  /** For outside support, the bloc it backs. */
  backs?: string;
}

/** Where every party stands right now, for the party-wise tally. */
export function getPartyPositions(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): PartyPosition[] {
  const tally = getNegotiationBlocTally(overview, save);
  const positions: PartyPosition[] = [];
  for (const bloc of tally) {
    const solo = bloc.parties.length === 1 && !["BJP", "INC"].includes(bloc.parties[0].partyId);
    for (const party of bloc.parties)
      positions.push({
        partyId: party.partyId,
        seats: party.seats,
        group: solo ? "Independent" : bloc.name,
        status: solo ? "INDEPENDENT" : "MEMBER",
      });
    for (const party of bloc.outsideSupporters)
      positions.push({
        partyId: party.partyId,
        seats: party.seats,
        group: "Independent",
        status: "OUTSIDE_SUPPORT",
        backs: bloc.name,
      });
  }
  return positions.sort((a, b) => b.seats - a.seats || a.partyId.localeCompare(b.partyId));
}

/** A bloc this size, or one of the three largest, actively recruits partners. */
const RECRUITER_MIN_SEATS = 60;
const EVENT_LOG_LIMIT = 200;

function snapshotOf(
  bloc: NegotiationTallyBloc,
  minority: boolean,
): NonNullable<NegotiationSave["majoritySnapshot"]> {
  return {
    id: bloc.id,
    name: bloc.name,
    seats: bloc.seats,
    parties: bloc.parties,
    memberSeats: bloc.memberSeats,
    outsideSupporters: bloc.outsideSupporters,
    convenerPartyId: bloc.convenerPartyId,
    primeMinisterPartyId: bloc.primeMinisterPartyId,
    ...(minority ? { minority: true } : {}),
  };
}

/**
 * One day of talks among the blocs themselves. Every bloc that is not led by the player (and every
 * party still standing alone, except the player's) takes part:
 *  - each recruiting bloc (60+ seats, or one of the three largest) approaches the most valuable
 *    unattached party that it would welcome (on about two days in three);
 *  - a party weighs every approach it received like any other offer (relationship, how close the bloc is
 *    to 272, the deadline, a seeded variation) and takes the best one it likes;
 *  - warm and decisive: it joins the bloc and shares ministries; otherwise it backs the bloc from
 *    outside; otherwise it turns the approach down and may be asked again tomorrow.
 * Parties already inside an alliance or front stay with it.
 */
function runAiNegotiationDay(
  overview: NegotiationOverview,
  save: NegotiationSave,
): NegotiationSave {
  const tally = getNegotiationBlocTally(overview, save);
  const player = overview.playerPartyId;
  // The player's bloc is the player's to run: they negotiate for it, or, standing alone, for no one.
  const led = (bloc: NegotiationTallyBloc) => bloc.isPlayerBloc;
  const recruiters = tally.filter(
    (bloc, index) =>
      !led(bloc) &&
      bloc.seats < overview.rules.majority &&
      (bloc.seats >= scaledSeats(RECRUITER_MIN_SEATS, overview) || index < 3),
  );
  // Whom the recruiters can approach:
  //  - parties standing alone, whatever the group is called ("Independent – NTK", a one-party front);
  //  - members of other alliances and fronts, except a bloc's largest party (it is the bloc), a bloc led
  //    by the player, and the player's own party. These can only be won over by a much warmer view.
  // BJP and INC convene NDA and INDIA and never leave them. The convener and prime-minister party of
  // any alliance or front are the heart of it and stay too; a party standing alone has no one to stay with.
  const nuclei = new Set([
    "BJP",
    "INC",
    ...tally
      .filter((bloc) => bloc.parties.length > 1)
      .flatMap((bloc) => [bloc.convenerPartyId, bloc.primeMinisterPartyId]),
  ]);
  const groupIdOf = new Map<string, string>();
  const groupNameOf = new Map<string, string>();
  const soloPartyOfGroup = new Map<string, string>();
  const loose: Array<{ partyId: string; seats: number; defects: boolean }> = [];
  for (const bloc of tally) {
    for (const party of bloc.parties) {
      groupIdOf.set(party.partyId, bloc.id);
      groupNameOf.set(party.partyId, bloc.name);
    }
    const solo = bloc.parties.length === 1 && bloc.outsideSupporters.length === 0;
    if (bloc.parties.length === 1) soloPartyOfGroup.set(bloc.id, bloc.parties[0].partyId);
    if (led(bloc)) continue;
    const biggest = bloc.parties.slice().sort((a, b) => b.seats - a.seats)[0];
    for (const party of bloc.parties) {
      if (party.partyId === player) continue;
      if (solo) {
        if (!nuclei.has(party.partyId)) loose.push({ ...party, defects: false });
      } else if (party.partyId !== biggest.partyId && !nuclei.has(party.partyId)) {
        loose.push({ ...party, defects: true });
      }
    }
  }

  interface Proposal {
    recruiter: NegotiationTallyBloc;
    score: number;
    relation: number;
  }
  const proposals = new Map<string, Proposal[]>();
  for (const recruiter of recruiters) {
    // Talks take time: a bloc makes its approach on about two days in three.
    if (randomFor(hashSeed(`${save.gameId}:active:${recruiter.id}:${save.day}`))() >= 0.65)
      continue;
    const ranked = loose
      .filter(
        (party) =>
          groupIdOf.get(party.partyId) !== recruiter.id &&
          blocWelcomes(party.partyId, recruiter.parties, recruiter.convenerPartyId).ok,
      )
      .map((party) => {
        const detail = scoreSupport(overview, save, party.partyId, recruiter.id, tally);
        // Each party has its own lasting leanings toward each bloc, fixed for the game.
        const affinity =
          (randomFor(hashSeed(`${save.gameId}:affinity:${party.partyId}:${recruiter.id}`))() -
            0.5) *
          0.4;
        // Walking out on an alliance is harder than leaving no alliance at all.
        const defection = party.defects ? -0.25 : 0;
        return {
          party,
          detail: detail && { ...detail, score: detail.score + affinity + defection },
        };
      })
      .filter((item): item is { party: (typeof loose)[number]; detail: SupportScore } =>
        Boolean(item.detail),
      )
      .sort((a, b) => b.party.seats - a.party.seats || b.detail.score - a.detail.score);
    // A bloc goes for the most valuable party that is plausibly willing; approaching someone who is
    // sure to refuse, day after day, would stall every other deal. With nobody plausible it only
    // occasionally tries the most promising long shot.
    const plausible = ranked.filter((item) => item.detail.score >= SUPPORT_ACCEPT_SCORE - 0.1);
    const longShot = ranked
      .slice()
      .sort((a, b) => b.detail.score - a.detail.score)
      .slice(0, 1)
      .filter(
        () => randomFor(hashSeed(`${save.gameId}:longshot:${recruiter.id}:${save.day}`))() < 0.25,
      );
    const chosen = plausible.length ? plausible.slice(0, 1) : longShot;
    for (const { party, detail } of chosen) {
      const list = proposals.get(party.partyId) ?? [];
      list.push({ recruiter, score: detail.score, relation: detail.relation });
      proposals.set(party.partyId, list);
    }
  }

  const assignments = { ...(save.partyAssignments ?? {}) };
  const outsideSupport = { ...(save.outsideSupport ?? {}) };
  const events = [...(save.events ?? [])];
  // Everyone sees who approached whom before the answers come in.
  for (const [partyId, list] of proposals)
    for (const proposal of list)
      events.push({
        day: save.day,
        kind: "APPROACH",
        text: `${proposal.recruiter.name} approached ${partyLabel(partyId)} for its support.`,
      });
  const moved = new Set<string>();
  const recruitedLeaders = new Set<string>();
  const order = [...proposals.entries()].sort(
    (a, b) =>
      Math.max(...b[1].map((p) => p.recruiter.seats)) -
      Math.max(...a[1].map((p) => p.recruiter.seats)),
  );
  for (const [partyId, list] of order) {
    const best = list.slice().sort((a, b) => b.score - a.score)[0];
    const label = partyLabel(partyId);
    // A party that recruits for its own group cannot be taken while others are joining that group today.
    const leaderBlocId = groupIdOf.get(partyId) ?? `PARTY:${partyId}`;
    const ownGroupBusy = [...moved].some(
      (id) => assignments[id]?.id === leaderBlocId || outsideSupport[id]?.blocId === leaderBlocId,
    );
    // A one-party recruiter that has itself just been taken can no longer recruit.
    const recruiterGone = [...moved].some((id) => soloPartyOfGroup.get(best.recruiter.id) === id);
    const from = groupNameOf.get(partyId);
    const leaving =
      (loose.find((item) => item.partyId === partyId)?.defects ?? false) && from
        ? `left ${from} and `
        : "";
    if (ownGroupBusy || recruiterGone || recruitedLeaders.has(best.recruiter.id)) continue;
    if (best.score < SUPPORT_ACCEPT_SCORE) {
      events.push({
        day: save.day,
        kind: "DECLINE",
        text: `${label} turned down ${best.recruiter.name}'s approach for now.`,
      });
      continue;
    }
    moved.add(partyId);
    recruitedLeaders.add(leaderBlocId);
    if (best.relation >= 0.15 && best.score >= 0.75) {
      assignments[partyId] = { id: best.recruiter.id, name: best.recruiter.name };
      events.push({
        day: save.day,
        kind: "JOIN",
        text: `${label} ${leaving}joined ${best.recruiter.name} and will share ministries.`,
        move: {
          partyId,
          blocId: best.recruiter.id,
          blocName: best.recruiter.name,
          arrangement: "JOIN",
        },
      });
    } else {
      outsideSupport[partyId] = {
        blocId: best.recruiter.id,
        blocName: best.recruiter.name,
        offerId: `AI-DAY${save.day}`,
      };
      events.push({
        day: save.day,
        kind: "OUTSIDE",
        text: `${label} ${leaving}will back ${best.recruiter.name} from outside, without joining the government.`,
        move: {
          partyId,
          blocId: best.recruiter.id,
          blocName: best.recruiter.name,
          arrangement: "OUTSIDE_SUPPORT",
        },
      });
    }
  }
  return {
    ...save,
    partyAssignments: assignments,
    outsideSupport,
    events: events.slice(-EVENT_LOG_LIMIT),
  };
}

/** Share of the seats a party must be lukewarm about before it abstains instead of voting. */
const FLOOR_SUPPORT_SCORE = 0.12;
/** A party tied to a rival alliance needs a much warmer view of the candidate to cross over. */
const FLOOR_CROSSOVER_SCORE = 0.3;
/** Outside supporters: at or below these scores (against the government's own members) a supporter votes No or abstains. */
const OUTSIDE_AGAINST_SCORE = -0.45;
const OUTSIDE_ABSTAIN_SCORE = -0.2;

/**
 * A vote of confidence on the floor of the House for `candidate`. The bloc's own members and formal
 * outside supporters vote for it. Every other party votes by how it sees the bloc's members, seat
 * weighted, with a seeded personal leaning: warm parties vote for, hostile ones against, and the rest
 * abstain. Members of a rival alliance (60+ seats) need to be much warmer to cross over. As in the real House the
 * motion needs a simple majority of the members present and voting, so abstentions can carry a minority government
 * through. On a tie the Speaker's casting vote keeps the status quo and the motion fails.
 */
export function runFloorTest(
  overview: NegotiationOverview,
  save: NegotiationSave,
  candidate: NegotiationTallyBloc,
  tally = getNegotiationBlocTally(overview, save),
  playerFront?: { name: string; partyIds: string[]; vote: FloorVote },
): FloorTestRecord {
  const members = new Set(candidate.parties.map((party) => party.partyId));
  const supporting = new Set([...members, ...candidate.outsideSupporters.map((party) => party.partyId)]);
  const groupOf = (partyId: string) =>
    tally.find(
      (bloc) =>
        bloc.parties.some((party) => party.partyId === partyId) ||
        bloc.outsideSupporters.some((party) => party.partyId === partyId),
    );
  const weight = candidate.parties.reduce((sum, member) => sum + member.seats, 0) || 1;
  const votes: FloorTestRecord["votes"] = [];
  const defectors = new Set<string>();

  // Members away on the day. The government's own parties and the player's side lose under 2% of their seats;
  // every other party loses 2-5%. A bloc within 10% of the government may whip its members in (60% of the time).
  const playerBloc = tally.find((bloc) => bloc.isPlayerBloc);
  const playerSide = new Set<string>([
    overview.playerPartyId,
    ...(playerFront?.partyIds ?? []),
    ...(playerBloc ? [...playerBloc.parties, ...playerBloc.outsideSupporters].map((party) => party.partyId) : []),
  ]);
  const rival = tally.filter((bloc) => bloc.id !== candidate.id).sort((a, b) => b.seats - a.seats)[0];
  const whipped =
    rival && candidate.seats > 0 && (candidate.seats - rival.seats) / candidate.seats < 0.1 &&
    randomFor(hashSeed(`${save.gameId}:whip:${rival.id}:${candidate.id}`))() < 0.6
      ? new Set([...rival.parties, ...rival.outsideSupporters].map((party) => party.partyId))
      : new Set<string>();
  const absentees: Array<{ partyId: string; seats: number }> = [];
  const absentOf = (partyId: string, seats: number): number => {
    if (whipped.has(partyId) && !supporting.has(partyId)) return 0;
    const draw = randomFor(hashSeed(`${save.gameId}:absent:${partyId}:${candidate.id}`));
    const low = supporting.has(partyId) || playerSide.has(partyId);
    const share = low ? draw() * 0.02 : 0.02 + draw() * 0.03;
    const away = Math.min(seats, Math.floor(seats * share + draw()));
    if (away > 0) absentees.push({ partyId, seats: away });
    return away;
  };
  for (const row of overview.partyRows) {
    if (members.has(row.partyId)) continue;
    const isOutsider = supporting.has(row.partyId);
    const relation =
      candidate.parties.reduce((sum, member) => {
        const resolved = getPoliticalRelationship(
          row.partyId,
          member.partyId,
          relationContext(overview.rules),
        );
        return sum + member.seats * RELATION_SCORE[resolved.relationship];
      }, 0) / weight;
    const leaning =
      (randomFor(hashSeed(`${save.gameId}:floor:${row.partyId}:${candidate.id}`))() - 0.5) * 0.3;
    const score = relation + leaning;
    const group = groupOf(row.partyId);
    const inRivalAlliance = Boolean(
      group &&
        group.id !== candidate.id &&
        group.parties.length > 1 &&
        group.seats >= scaledSeats(60, overview),
    );
    const ownFront = playerFront?.partyIds.includes(row.partyId);
    if (isOutsider) {
      // An outside supporter joined through its front's agreement. A party that is a rival of the government's members
      // can still break ranks on the floor: a strong rival votes No, a rival abstains, everyone else keeps its word.
      const own = (randomFor(hashSeed(`${save.gameId}:outside:${row.partyId}:${candidate.id}`))() - 0.5) * 0.2;
      const outsideScore = relation + own;
      const outsideVote: FloorVote =
        outsideScore <= OUTSIDE_AGAINST_SCORE ? "AGAINST" : outsideScore <= OUTSIDE_ABSTAIN_SCORE ? "ABSTAIN" : "FOR";
      if (outsideVote !== "FOR") {
        defectors.add(row.partyId);
        votes.push({ partyId: row.partyId, seats: row.seats - absentOf(row.partyId, row.seats), vote: outsideVote, outsideDefector: true });
      }
      continue;
    }
    const vote: FloorVote = ownFront && playerFront
      ? playerFront.vote
      : inRivalAlliance
      ? score >= FLOOR_CROSSOVER_SCORE
        ? "FOR"
        : score <= 0.05
          ? "AGAINST"
          : "ABSTAIN"
      : score >= FLOOR_SUPPORT_SCORE
        ? "FOR"
        : score <= -FLOOR_SUPPORT_SCORE
          ? "AGAINST"
          : "ABSTAIN";
    votes.push({ partyId: row.partyId, seats: row.seats - absentOf(row.partyId, row.seats), vote });
  }
  const groupMap = new Map<string, { id: string; name: string; partyIds: string[] }>();
  groupMap.set(candidate.id, { id: candidate.id, name: candidate.name, partyIds: [...supporting].filter((id) => !defectors.has(id)) });
  for (const item of votes) {
    const group = groupOf(item.partyId);
    const key = group ? group.id : item.partyId;
    const entry = groupMap.get(key) ?? { id: key, name: group ? group.name : item.partyId, partyIds: [] };
    entry.partyIds.push(item.partyId);
    groupMap.set(key, entry);
  }
  const sum = (kind: FloorVote) =>
    votes.filter((item) => item.vote === kind).reduce((n, item) => n + item.seats, 0);
  const memberSeats = candidate.parties.reduce((n, party) => n + party.seats - absentOf(party.partyId, party.seats), 0);
  const loyalOutside = candidate.outsideSupporters
    .filter((party) => !defectors.has(party.partyId))
    .reduce((n, party) => n + party.seats - absentOf(party.partyId, party.seats), 0);
  const forSeats = memberSeats + loyalOutside + sum("FOR");
  const againstSeats = sum("AGAINST");
  return {
    blocId: candidate.id,
    blocName: candidate.name,
    blocSeats: candidate.seats,
    forSeats,
    againstSeats,
    abstainSeats: sum("ABSTAIN"),
    forOwnedSeats:
      forSeats +
      absentees
        .filter((item) => (supporting.has(item.partyId) && !defectors.has(item.partyId)) || votes.some((vote) => vote.partyId === item.partyId && vote.vote === "FOR"))
        .reduce((n, item) => n + item.seats, 0),
    absentSeats: absentees.reduce((n, item) => n + item.seats, 0),
    absentees,
    ...(whipped.size && rival ? { whippedBloc: rival.name } : {}),
    votesCast: forSeats + againstSeats,
    needed: Math.floor((forSeats + againstSeats) / 2) + 1,
    tie: forSeats === againstSeats,
    passed: forSeats > againstSeats,
    votes,
    groups: [...groupMap.values()],
    ...(playerFront ? { playerFront } : {}),
    supporters: [...candidate.parties, ...candidate.outsideSupporters.filter((party) => !defectors.has(party.partyId))].map((party) => ({
      partyId: party.partyId,
      seats: party.seats - (absentees.find((item) => item.partyId === party.partyId)?.seats ?? 0),
      vote: "FOR" as FloorVote,
    })),
  };
}

/**
 * Who sits where, left to right from the Speaker: the Main Opposition (the biggest bloc that voted against), the rest of
 * the Opposition, the neutral parties that abstained, the outside supporters, and the government.
 */
export function buildHouseSeating(overview: NegotiationOverview, save: NegotiationSave): HouseSeating | null {
  const gov = save.majoritySnapshot;
  if (!gov) return null;
  const tally = getNegotiationBlocTally(overview, save);
  const taken = new Set<string>();
  const members = gov.parties.filter((party) => party.seats > 0);
  members.forEach((party) => taken.add(party.partyId));
  // How each party voted when the government's floor test was held. Parties that abstained sit between the opposition
  // and the outside support; parties that voted Aye without being formal supporters sit with the outside support.
  const record = save.outcome?.floorTests.find((item) => item.blocId === gov.id) ?? save.outcome?.floorTests.at(-1);
  const voteOf = (partyId: string): FloorVote => record?.votes.find((item) => item.partyId === partyId)?.vote ?? "AGAINST";
  // Only a party that agreed to back the government in negotiation is outside support. A party that merely voted Aye in
  // the floor test stays with the opposition.
  const negotiated = new Set((tally.find((bloc) => bloc.id === gov.id)?.outsideSupporters ?? gov.outsideSupporters ?? []).map((party) => party.partyId));
  const outside = (gov.outsideSupporters ?? []).filter((party) => party.seats > 0 && !taken.has(party.partyId) && negotiated.has(party.partyId));
  outside.forEach((party) => taken.add(party.partyId));
  const rest = tally
    .map((bloc) => ({
      id: bloc.id,
      name: bloc.name,
      parties: [...bloc.parties, ...bloc.outsideSupporters.map((party) => ({ partyId: party.partyId, seats: party.seats }))]
        .filter((party, index, all) => party.seats > 0 && !taken.has(party.partyId) && all.findIndex((x) => x.partyId === party.partyId) === index),
    }))
    .filter((bloc) => bloc.parties.length > 0);
  // A party appears once even if two blocs list it.
  const seen = new Set<string>();
  const clean = rest
    .map((bloc) => ({ ...bloc, parties: bloc.parties.filter((party) => (seen.has(party.partyId) ? false : (seen.add(party.partyId), true))) }))
    .filter((bloc) => bloc.parties.length > 0);
  const seatsOf = (bloc: { parties: Array<{ seats: number }> }) => bloc.parties.reduce((sum, party) => sum + party.seats, 0);
  // A bloc whose parties voted differently splits across the House. A party that votes with another front leaves its own:
  // on its own it goes by its party name, and two or more that vote the same way form a new front with a fresh name. The
  // rest keep the front's name.
  const usedNames = new Set<string>([gov.name, ...tally.map((bloc) => bloc.name), ...clean.map((bloc) => bloc.name)]);
  const partyLabel = (partyId: string) => (partiesData.parties as Array<{ id: string; name: string }>).find((party) => party.id === partyId)?.name ?? partyId;
  const against: Array<(typeof clean)[number] & { aye?: boolean }> = [];
  const neutral: typeof clean = [];
  for (const bloc of clean) {
    const groups = (["AGAINST", "FOR", "ABSTAIN"] as FloorVote[])
      .map((vote) => ({ vote, parties: bloc.parties.filter((party) => voteOf(party.partyId) === vote) }))
      .filter((group) => group.parties.length);
    const anchor = groups.find((group) => group.vote === "AGAINST") ?? [...groups].sort((x, y) => seatsOf(y) - seatsOf(x))[0];
    for (const group of groups) {
      const keeps = group === anchor;
      const alone = group.parties.length === 1;
      const name = keeps && (!alone || bloc.parties.length === 1) ? bloc.name : alone ? partyLabel(group.parties[0].partyId) : nextFrontName(usedNames);
      usedNames.add(name);
      const part = { ...bloc, id: keeps ? bloc.id : `${bloc.id}:${group.vote}`, name, parties: group.parties };
      if (group.vote === "ABSTAIN") neutral.push(part);
      else against.push({ ...part, aye: group.vote === "FOR" });
    }
  }
  // Blocs that voted against come first (the biggest is the Main Opposition), then those that voted Aye without joining.
  against.sort((a, b) => Number(Boolean(a.aye)) - Number(Boolean(b.aye)) || seatsOf(b) - seatsOf(a));
  neutral.sort((a, b) => seatsOf(b) - seatsOf(a));
  // The Main Opposition is the biggest bloc among those who voted against. If nobody did, the biggest bloc left.
  if (!against.length && neutral.length) against.push(neutral.shift()!);
  const blocs: HouseSeating["blocs"] = [
    { id: gov.id, name: gov.name, side: "GOVERNMENT", parties: members },
    ...(outside.length ? [{ id: "OUTSIDE", name: "Outside support", side: "OUTSIDE" as const, parties: outside }] : []),
    ...against.map(({ aye, ...bloc }, index) => ({ ...bloc, side: (index === 0 && !aye ? "OPPOSITION" : "OTHERS") as HouseSide })),
    ...neutral.map((bloc) => ({ ...bloc, side: "NEUTRAL" as HouseSide })),
  ];
  // Safety net: no two blocs share a name. A one-party bloc keeps its party name; a bigger one is renamed.
  const nameCount = new Map<string, number>();
  blocs.forEach((bloc) => nameCount.set(bloc.name, (nameCount.get(bloc.name) ?? 0) + 1));
  const claimed = new Set<string>();
  for (const bloc of [...blocs].sort((x, y) => x.parties.length - y.parties.length)) {
    if ((nameCount.get(bloc.name) ?? 0) > 1 && claimed.has(bloc.name)) {
      const fresh = nextFrontName(new Set([...usedNames, ...blocs.map((other) => other.name)]));
      usedNames.add(fresh);
      bloc.name = fresh;
    }
    claimed.add(bloc.name);
  }
  const away = new Map((record?.absentees ?? []).map((item) => [item.partyId, item.seats]));
  if (away.size)
    for (const bloc of blocs)
      bloc.parties = bloc.parties.map((party) => (away.has(party.partyId) ? { ...party, absent: away.get(party.partyId) } : party));
  const total = blocs.reduce((sum, bloc) => sum + seatsOf(bloc), 0);
  return {
    total,
    majority: overview.majorityMark,
    playerPartyId: overview.playerPartyId,
    governmentName: gov.name,
    governmentSeats: gov.seats,
    headPartyId: gov.primeMinisterPartyId,
    deputyPartyId: negotiatedDeputyPartyId(save, overview.playerPartyId, members.map((party) => party.partyId)),
    blocs,
  };
}

/** The party promised the Deputy PM / Deputy CM post in an accepted deal, if it sits in the government. */
export function negotiatedDeputyPartyId(save: NegotiationSave, playerPartyId: string, governmentPartyIds: string[]): string | undefined {
  for (const offer of save.offers) {
    if (offer.status !== "ACCEPTED" || offer.arrangement !== "JOIN") continue;
    if (!/Deputy (?:Prime|Chief) Minister post:\s*Yes/i.test(offer.terms)) continue;
    const recipient = offer.id.startsWith("INCOMING-") || offer.playerAsks ? playerPartyId : (offer.targetPartyIds[0] ?? playerPartyId);
    return governmentPartyIds.includes(recipient) ? recipient : undefined;
  }
  return undefined;
}

/** A stored House (older saves, or one built before the deal) gets the deputy filled in from the accepted offers. */
export function houseWithDeputy(house: HouseSeating | null | undefined, save: NegotiationSave, extraPartyId?: string | null): HouseSeating | null {
  if (!house) return null;
  const members = house.blocs.filter((bloc) => bloc.side === "GOVERNMENT").flatMap((bloc) => bloc.parties.map((party) => party.partyId));
  const found = house.deputyPartyId ?? negotiatedDeputyPartyId(save, house.playerPartyId, members) ?? (extraPartyId && members.includes(extraPartyId) ? extraPartyId : undefined);
  return found === house.deputyPartyId ? house : { ...house, deputyPartyId: found };
}

/**
 * The player's own front, when it must vote in `candidate`'s floor test: the player leads an alliance or front of two or
 * more parties that is not a N.D.A or I.N.D.I.A style bloc (those hold BJP or INC), and is not part of, or already
 * backing, the bloc being tested.
 */
export function playerFrontFor(
  tally: NegotiationTallyBloc[],
  candidate: NegotiationTallyBloc,
  playerPartyId: string,
): { name: string; partyIds: string[]; seats: number } | null {
  const mine = tally.find((bloc) => bloc.isPlayerBloc);
  if (!mine || mine.id === candidate.id || mine.parties.length < 2) return null;
  if (mine.parties.some((party) => party.partyId === "bjp" || party.partyId === "inc")) return null;
  const backing = new Set([
    ...candidate.parties.map((party) => party.partyId),
    ...candidate.outsideSupporters.map((party) => party.partyId),
  ]);
  if (backing.has(playerPartyId)) return null;
  return {
    name: mine.name,
    partyIds: mine.parties.map((party) => party.partyId),
    seats: mine.parties.reduce((sum, party) => sum + party.seats, 0),
  };
}

type FloorStep = { record: FloorTestRecord } | { pending: { blocId: string; blocName: string } };

/** Runs one floor test, or stops to wait for the player's front to vote. */
function floorTestStep(
  overview: NegotiationOverview,
  save: NegotiationSave,
  bloc: NegotiationTallyBloc,
  tally: NegotiationTallyBloc[],
): FloorStep {
  const front = playerFrontFor(tally, bloc, overview.playerPartyId);
  if (!front) return { record: runFloorTest(overview, save, bloc, tally) };
  const vote = save.floorVotes?.[bloc.id];
  if (!vote) return { pending: { blocId: bloc.id, blocName: bloc.name } };
  return { record: runFloorTest(overview, save, bloc, tally, { name: front.name, partyIds: front.partyIds, vote }) };
}

/** The player's front voting Aye on a bloc that carries makes it that bloc's outside support. */
function withPlayerBacking(
  snapshot: NonNullable<NegotiationSave["majoritySnapshot"]>,
  record: FloorTestRecord,
): NonNullable<NegotiationSave["majoritySnapshot"]> {
  if (!record.passed || record.playerFront?.vote !== "FOR") return snapshot;
  const known = new Set([
    ...snapshot.parties.map((party) => party.partyId),
    ...(snapshot.outsideSupporters ?? []).map((party) => party.partyId),
  ]);
  const added = record.playerFront.partyIds
    .filter((id) => !known.has(id))
    .map((partyId) => ({ partyId, seats: record.votes.find((item) => item.partyId === partyId)?.seats ?? 0 }))
    .filter((party) => party.seats > 0);
  if (!added.length) return snapshot;
  return {
    ...snapshot,
    seats: snapshot.seats + added.reduce((sum, party) => sum + party.seats, 0),
    outsideSupporters: [...(snapshot.outsideSupporters ?? []), ...added],
  };
}

/** Outside supporters that voted No or abstained are not backing the government: they leave its support and its seats. */
function withoutDefectors(
  snapshot: NonNullable<NegotiationSave["majoritySnapshot"]>,
  record: FloorTestRecord,
): NonNullable<NegotiationSave["majoritySnapshot"]> {
  const out = new Set(record.votes.filter((item) => item.outsideDefector).map((item) => item.partyId));
  if (!out.size) return snapshot;
  const kept = (snapshot.outsideSupporters ?? []).filter((party) => !out.has(party.partyId));
  const lost = (snapshot.outsideSupporters ?? []).filter((party) => out.has(party.partyId)).reduce((n, party) => n + party.seats, 0);
  return { ...snapshot, seats: snapshot.seats - lost, outsideSupporters: kept };
}

/** What each choice would do to `blocId`'s floor test, so the player can decide how their front votes. */
export function previewPlayerFloorVote(
  overview: NegotiationOverview,
  save: NegotiationSave,
  blocId: string,
): {
  front: { name: string; seats: number };
  bloc: { name: string; seats: number };
  withoutFront: { forSeats: number; againstSeats: number; abstainSeats: number };
  options: Record<FloorVote, { passed: boolean; forSeats: number; againstSeats: number }>;
} | null {
  const tally = getNegotiationBlocTally(overview, save);
  const bloc = tally.find((item) => item.id === blocId);
  if (!bloc) return null;
  const front = playerFrontFor(tally, bloc, overview.playerPartyId);
  if (!front) return null;
  const run = (vote: FloorVote) => runFloorTest(overview, save, bloc, tally, { name: front.name, partyIds: front.partyIds, vote });
  const abstain = run("ABSTAIN");
  const pick = (record: FloorTestRecord) => ({ passed: record.passed, forSeats: record.forSeats, againstSeats: record.againstSeats });
  return {
    front: { name: front.name, seats: front.seats },
    bloc: { name: bloc.name, seats: bloc.seats },
    withoutFront: { forSeats: abstain.forSeats, againstSeats: abstain.againstSeats, abstainSeats: abstain.abstainSeats - front.seats },
    options: { FOR: pick(run("FOR")), AGAINST: pick(run("AGAINST")), ABSTAIN: pick(abstain) },
  };
}

/**
 * What happens when the 14 days and the extension week end without a bloc at 272 seats. The largest
 * bloc is invited to form the government and must win a floor test; if it fails, the next largest blocs
 * (each with at least 80 seats, scaled) are invited in turn. The result is one of:
 *  - FLOOR_TEST_MAJORITY: the vote carried with 272+ votes for it, so it has a working majority;
 *  - MINORITY_GOVERNMENT: it carried on abstentions with fewer than 272 votes for it;
 *  - HUNG_PARLIAMENT: no invited bloc could win, so there is no government and fresh elections follow.
 * Also repairs saves that were closed by the old deadline without a government.
 */
export function resolveNegotiationDeadline(
  save: NegotiationSave,
  overview: NegotiationOverview,
  /** Floor tests that already failed (a bloc that reached the majority but lost its vote): those blocs are not tested again. */
  prior?: { floorTests: FloorTestRecord[]; events: NonNullable<NegotiationSave["events"]> },
): NegotiationSave {
  if (save.majoritySnapshot || save.outcome) return save;
  const tally = getNegotiationBlocTally(overview, save);
  // The largest bloc is invited first, then every other bloc, alliance or front with enough seats, in order of
  // seats. Each gets a floor test; the first to carry forms the government, and only if all fail is it hung.
  const tested = new Set((prior?.floorTests ?? []).map((item) => item.blocId));
  const invited = tally.filter((bloc, index) => index === 0 || bloc.seats >= scaledSeats(80, overview)).filter((bloc) => !tested.has(bloc.id));
  const floorTests: FloorTestRecord[] = [...(prior?.floorTests ?? [])];
  const events = [...(prior?.events ?? save.events ?? [])];
  const day = Math.min(save.day, overview.rules.totalDays);
  let winner: { bloc: NegotiationTallyBloc; record: FloorTestRecord } | null = null;
  for (const bloc of invited) {
    const step = floorTestStep(overview, save, bloc, tally);
    if ("pending" in step)
      return persistNegotiationSave({ ...save, completed: true, pendingFloorVote: { ...step.pending, stage: "DEADLINE" } });
    const record = step.record;
    floorTests.push(record);
    events.push({
      day,
      text: `Floor test for ${bloc.name}: ${record.forSeats} for, ${record.againstSeats} against, ${record.abstainSeats} abstaining. ${record.passed ? "It carried." : "It failed."}`,
    });
    if (record.passed) {
      winner = { bloc, record };
      break;
    }
  }
  if (!winner) {
    events.push({ day, text: "No bloc could win a floor test. The result is a hung parliament." });
    return persistNegotiationSave({
      ...save,
      completed: true,
      winningBlocId: undefined,
      outcome: { kind: "HUNG_PARLIAMENT", floorTests },
      events: events.slice(-EVENT_LOG_LIMIT),
    });
  }
  const { bloc, record } = winner;
  const formalMajority = (record.forOwnedSeats ?? record.forSeats) >= overview.rules.majority;
  const backers = record.votes.filter((item) => item.vote === "FOR");
  const snapshot = formalMajority
    ? {
        ...snapshotOf(bloc, false),
        seats: record.forOwnedSeats ?? record.forSeats,
        outsideSupporters: [
          ...bloc.outsideSupporters.filter((party) => !record.votes.some((item) => item.outsideDefector && item.partyId === party.partyId)),
          ...backers.map((item) => ({ partyId: item.partyId, seats: item.seats })),
        ],
      }
    : withPlayerBacking(withoutDefectors(snapshotOf(bloc, true), record), record);
  events.push({
    day,
    text: formalMajority
      ? `${bloc.name} won the floor test with ${record.forSeats} votes and forms the government.`
      : `${bloc.name} survived the floor test on abstentions and forms a minority government.`,
  });
  return persistWithHouse(overview, {
    ...save,
    completed: true,
    winningBlocId: bloc.id,
    majoritySnapshot: snapshot,
    pendingFloorVote: undefined,
    outcome: { kind: formalMajority ? "FLOOR_TEST_MAJORITY" : "MINORITY_GOVERNMENT", floorTests },
    events: events.slice(-EVENT_LOG_LIMIT),
  });
}

/** Saves a decided result together with the House seating it produced. */
function persistWithHouse(overview: NegotiationOverview, next: NegotiationSave): NegotiationSave {
  const house = next.outcome ? buildHouseSeating(overview, next) : null;
  return persistNegotiationSave(next.outcome && house ? { ...next, outcome: { ...next.outcome, house } } : next);
}

/** A bloc that reached the majority still goes through a floor test; waits for the player's front if it must vote. */
function completeMajority(
  save: NegotiationSave,
  overview: NegotiationOverview,
  majority: NegotiationTallyBloc,
  day: number,
): NegotiationSave {
  const step = floorTestStep(overview, save, majority, getNegotiationBlocTally(overview, save));
  if ("pending" in step)
    return persistNegotiationSave({
      ...save,
      completed: true,
      winningBlocId: majority.id,
      pendingFloorVote: { ...step.pending, stage: "MAJORITY" },
    });
  const record = step.record;
  if (!record.passed) {
    // The bloc counted on outside support that broke ranks, so it lost its floor test and cannot form the government.
    // The next blocs are invited in turn; only if all of them fail is the House hung.
    const events = [
      ...(save.events ?? []),
      { day, text: `${majority.name} reached ${majority.seats} seats with outside support, but ${record.forSeats} voted for and ${record.againstSeats} against. It failed the floor test.` },
    ];
    return resolveNegotiationDeadline({ ...save, winningBlocId: undefined, pendingFloorVote: undefined }, overview, { floorTests: [record], events });
  }
  const snapshotForMajority = withPlayerBacking(withoutDefectors(snapshotOf(majority, false), record), record);
  return persistWithHouse(overview, {
    ...save,
    completed: true,
    winningBlocId: majority.id,
    pendingFloorVote: undefined,
    majoritySnapshot: snapshotForMajority,
    outcome: { kind: snapshotForMajority.seats >= overview.rules.majority ? "MAJORITY" : "MINORITY_GOVERNMENT", floorTests: [record] },
    events: [
      ...(save.events ?? []),
      { day, text: `${majority.name} reached ${majority.seats} seats and will form the government.` },
      {
        day,
        text: `Floor test for ${majority.name}: ${record.forSeats} for, ${record.againstSeats} against, ${record.abstainSeats} abstaining. ${record.passed ? "It carried." : "It failed."}`,
      },
    ].slice(-EVENT_LOG_LIMIT),
  });
}

/** The player's front votes in the floor test that is waiting; the talks then carry on to the next test or the result. */
export function submitPlayerFloorVote(
  save: NegotiationSave,
  overview: NegotiationOverview,
  vote: FloorVote,
): NegotiationSave {
  const pending = save.pendingFloorVote;
  if (!pending) return save;
  const base: NegotiationSave = {
    ...save,
    floorVotes: { ...(save.floorVotes ?? {}), [pending.blocId]: vote },
    pendingFloorVote: undefined,
  };
  if (pending.stage === "DEADLINE") return resolveNegotiationDeadline(base, overview);
  if (pending.stage === "OUTRIGHT") {
    persistNegotiationSave(base);
    return recordMajorityWithoutNegotiation(base.gameId, overview) ?? base;
  }
  const bloc = getNegotiationBlocTally(overview, base).find((item) => item.id === pending.blocId);
  return bloc ? completeMajority(base, overview, bloc, base.day) : persistNegotiationSave(base);
}

/**
 * Ends the day. In order: the player's accepted agreements take effect, the other blocs and parties
 * negotiate among themselves (unless `ai: false`), and each bloc is checked against 272. If nobody has
 * 272 by day 14, talks continue for a 7-day extension week; advancing from day 21 closes them and
 * resolveNegotiationDeadline decides between a floor-test government, a minority government and a hung
 * parliament.
 */
export function advanceNegotiationDay(
  save: NegotiationSave,
  overview?: NegotiationOverview,
  options: { ai?: boolean } = {},
): NegotiationSave {
  if (save.completed) return save;
  // Accepted agreements only take effect on the tally when the player advances to the next day.
  const committed = overview
    ? commitAcceptedAgreements(save, overview)
    : {
        assignments: save.partyAssignments ?? {},
        outsideSupport: save.outsideSupport ?? {},
        blocNames: save.blocNames ?? {},
        offers: save.offers,
      };
  const rules = rulesOf(save, overview);
  const finalDay = save.day >= rules.totalDays;
  const nextDay = finalDay ? rules.totalDays : save.day + 1;
  // Agreements the player made take effect first, each one a step the page can replay.
  const takeEffect: NegotiationEvent[] = [];
  if (overview) {
    const me = overview.playerPartyId;
    for (const [partyId, to] of Object.entries(committed.assignments))
      if (save.partyAssignments?.[partyId]?.id !== to.id)
        takeEffect.push({
          day: save.day,
          kind: partyId === me ? "PLAYER" : "JOIN",
          text:
            partyId === me
              ? `Your agreement took effect: your party joined ${to.name}.`
              : `${partyLabel(partyId)} joined ${to.name} under your agreement.`,
          move: { partyId, blocId: to.id, blocName: to.name, arrangement: "JOIN" },
        });
    for (const [partyId, to] of Object.entries(committed.outsideSupport))
      if (!save.outsideSupport?.[partyId])
        takeEffect.push({
          day: save.day,
          kind: partyId === me ? "PLAYER" : "OUTSIDE",
          text:
            partyId === me
              ? `Your agreement took effect: your party now backs ${to.blocName} from outside.`
              : `${partyLabel(partyId)} now backs ${to.blocName} from outside under your agreement.`,
          move: {
            partyId,
            blocId: to.blocId,
            blocName: to.blocName,
            arrangement: "OUTSIDE_SUPPORT",
          },
        });
  }
  let next: NegotiationSave = {
    ...save,
    day: save.day,
    partyAssignments: committed.assignments,
    outsideSupport: committed.outsideSupport,
    blocNames: committed.blocNames,
    offers: committed.offers,
    events: [...(save.events ?? []), ...takeEffect],
  };
  if (!overview)
    return persistNegotiationSave({ ...next, day: nextDay, completed: finalDay || next.completed });

  const findMajority = (candidate: NegotiationSave) =>
    getNegotiationBlocTally(overview, candidate).find((bloc) => bloc.seats >= rules.majority);
  if (!findMajority(next) && options.ai !== false) next = runAiNegotiationDay(overview, next);
  const majority = findMajority(next);
  next = { ...next, day: nextDay };
  if (majority) return completeMajority(next, overview, majority, save.day);
  if (finalDay)
    return resolveNegotiationDeadline({ ...next, day: rules.totalDays }, overview);
  if (save.day === rules.days)
    next = {
      ...next,
      events: [
        ...(next.events ?? []),
        {
          day: save.day,
          text: `The ${rules.days} days are over and no bloc has ${rules.majority} seats. The talks are extended by ${rules.extensionDays} days.`,
        },
      ].slice(-EVENT_LOG_LIMIT),
    };
  return persistNegotiationSave(createPartyRequests(refreshIncomingOffers(next, overview), overview));
}

/**
 * When one bloc already has 272 seats there are no talks, but the cabinet stage still needs to know who
 * governs. This records that bloc as the majority (once) so the cabinet can be formed from it.
 */
export function recordMajorityWithoutNegotiation(
  gameId: string,
  overview: NegotiationOverview,
): NegotiationSave | null {
  const existing = loadNegotiationSave(gameId, overview.rules.kind);
  if (existing.majoritySnapshot) return existing;
  const bloc = overview.blocs.find((item) => item.seats >= overview.rules.majority);
  if (!bloc) return null;
  const tallyBloc = getNegotiationBlocTally(overview).find((item) => item.id === bloc.id);
  const seatsByParty = new Map(overview.partyRows.map((row) => [row.partyId, row.seats]));
  const parties = bloc.partyIds
    .map((partyId) => ({ partyId, seats: seatsByParty.get(partyId) ?? 0 }))
    .filter((party) => party.seats > 0);
  // The bloc holds a majority on its own seats, so how the player's front votes cannot change the result: the front
  // simply sits in opposition and nobody is asked.
  const allTally = tallyBloc ? getNegotiationBlocTally(overview, existing) : [];
  const front = tallyBloc ? playerFrontFor(allTally, tallyBloc, overview.playerPartyId) : null;
  const record = tallyBloc
    ? runFloorTest(overview, existing, tallyBloc, allTally, front ? { name: front.name, partyIds: front.partyIds, vote: "AGAINST" } : undefined)
    : undefined;
  return persistWithHouse(overview, {
    ...existing,
    completed: true,
    winningBlocId: bloc.id,
    pendingFloorVote: undefined,
    outcome: {
      kind: "MAJORITY",
      floorTests: record ? [record] : [],
    },
    majoritySnapshot: {
      id: bloc.id,
      name: bloc.name,
      seats: bloc.seats,
      parties,
      memberSeats: bloc.seats,
      outsideSupporters: [],
      convenerPartyId: tallyBloc?.convenerPartyId,
      primeMinisterPartyId: tallyBloc?.primeMinisterPartyId,
    },
  });
}

// ---------------------------------------------------------------------------
// Offer packages and AI decisions
// ---------------------------------------------------------------------------

export interface PortfolioPackage {
  key: number;
  big: number;
  small: number;
  /** Union cabinet only: MoS (Independent Charge). Always 0 for a state cabinet. */
  independent: number;
  /** Union cabinet only: Regular MoS. Always 0 for a state cabinet. */
  regular: number;
}
/**
 * Points of ministries a party wants in return for formally joining a bloc. The figures are written
 * for a cabinet of 84 points and scaled to the cabinet actually being shared (the Union cabinet is
 * now 236 points), so TOTAL_PORTFOLIO_POINTS stays 84 as the scaling base.
 */
/** A party is satisfied by a package worth at least this share of its price (rounded up). */
export const SATISFACTION_SHARE = 0.8;
export function satisfiedAt(price: number): number {
  return Math.ceil(price * SATISFACTION_SHARE);
}

export const JOIN_ACCEPTANCE_POINTS = 10;
export const TOTAL_PORTFOLIO_POINTS = 84;
/** Points a party wants to join, scaled to the size of the cabinet being shared. */
export function joinAcceptancePoints(rules: NegotiationRules): number {
  return Math.max(3, Math.round((JOIN_ACCEPTANCE_POINTS * rules.portfolioPoints) / TOTAL_PORTFOLIO_POINTS));
}
/** What the Deputy PM / Deputy CM post is worth, in cabinet points. */
export function deputyPostPoints(rules: NegotiationRules): number {
  // A state's Deputy Chief Minister is worth two Ministers.
  return DEPUTY_CM_POINTS;
}

/** Parties with up to this many seats are priced and limited by their seats, not by cabinet points. */
export const TINY_PARTY_SEATS = 5;
/** Posts a tiny party is assured (about a third of its seats) and the most it may hold (half), at least one. */
export function tinyPostLimits(seats: number): { assured: number; max: number } {
  return { assured: Math.max(1, Math.round(seats * 0.33)), max: Math.max(1, Math.floor(seats * 0.5)) };
}
/** True when the bloc is short of a majority and this party's seats alone take it over. */
export function decidesGovernment(rules: NegotiationRules, blocSeats: number, partySeats: number): boolean {
  return blocSeats < rules.majority && blocSeats + partySeats >= rules.majority;
}
/** The packages a tiny party gets: Small ministries, plus one Big ministry if its seats decide the government. */
function tinyPackage(posts: number, pivotal: boolean, kind: NegotiationElectionKind = "ASSEMBLY"): PortfolioPackage {
  // A state cabinet has only Ministers (`big` in a package) and Deputy Ministers (`small`): a tiny party gets Ministers.
  return { key: 0, big: posts, small: 0, independent: 0, regular: 0 };
}
/** What a tiny party is assured: a third of its seats in posts (at least one), one of them Big if it decides the government. */
export function tinyAssuredPackage(seats: number, pivotal: boolean, kind: NegotiationElectionKind = "ASSEMBLY"): PortfolioPackage {
  return tinyPackage(tinyPostLimits(seats).assured, pivotal, kind);
}
/** The best a tiny party can be given: half its seats in posts, one of them Big if it decides the government. */
export function tinyBestPackage(seats: number, pivotal: boolean, kind: NegotiationElectionKind = "ASSEMBLY"): PortfolioPackage {
  return tinyPackage(tinyPostLimits(seats).max, pivotal, kind);
}
/**
 * What a single party needs to join a bloc, in points (Lok Sabha). It follows the party's share of the
 * bloc's seats, never less than two Small ministries and never more than the full join price. A party
 * with up to five seats asks for posts rather than points: the posts it is assured, Small ministries or,
 * if its seats decide the government, one Big ministry and Small ones. A larger party that decides the
 * government pays the full price. In a State Assembly a party with up to five seats asks for the Ministers it is assured,
 * and a larger party pays the full price.
 */
export function partyJoinPrice(rules: NegotiationRules, partySeats: number, blocSeats: number): number {
  const full = joinAcceptancePoints(rules);
  const pivotal = decidesGovernment(rules, blocSeats, partySeats);
  // A State party with up to five seats asks only for the Ministers it is assured; a larger one pays the full price.
  return partySeats <= TINY_PARTY_SEATS ? portfolioPackageValue(tinyAssuredPackage(partySeats, pivotal, rules.kind), rules.kind) : full;
}
/** The posts counted in an offer's terms. */
export function parsePostCounts(terms: string): PortfolioPackage | undefined {
  const m = terms.match(/(\d+) Key Cabinet Ministry; (\d+) Big Cabinet Ministry; (\d+) Small Cabinet Ministry; (\d+) MoS \(Independent Charge\); (\d+) Regular MoS/i);
  return m ? { key: +m[1], big: +m[2], small: +m[3], independent: +m[4], regular: +m[5] } : undefined;
}
/**
 * Whether an offer respects what a tiny party may hold: at most half its seats in posts, no Deputy PM post,
 * no Key ministry, and a Big ministry only (one) if its seats decide the government.
 */
export function withinTinyLimit(
  terms: string,
  tiny: { seats: number; pivotal: boolean },
): boolean {
  if (/Deputy (?:Prime|Chief) Minister post:\s*Yes/i.test(terms)) return false;
  const posts = parsePostCounts(terms);
  if (!posts) return true;
  const total = posts.key + posts.big + posts.small + posts.independent + posts.regular;
  if (total > tinyPostLimits(tiny.seats).max) return false;
  if (posts.key > 0) return false;
  return tiny.pivotal ? posts.big <= 1 : posts.big === 0;
}
/** The most a state cabinet can hold: every Minister post and every Deputy Minister post. */
const STATE_TIER_COUNTS = { key: 0, big: MINISTER_COUNT, small: DEPUTY_COUNT };
export const STATE_PACKAGE_LIMITS = STATE_TIER_COUNTS;

type PostSource = { status: string; arrangement: string; terms: string };
const POST_TIERS_ORDER: Array<keyof PortfolioPackage> = ["key", "big", "small", "independent", "regular"];

/** The posts a deal's terms promise, whatever the election: Union tiers, or Ministers and Deputy Ministers. */
export function promisedPosts(terms: string): PortfolioPackage | undefined {
  const union = parsePostCounts(terms);
  if (union) return union;
  const state = parseStatePosts(terms);
  return state ? { key: 0, big: state.ministers, small: state.deputies, independent: 0, regular: 0 } : undefined;
}

/** Most posts of each kind that deals can promise. A state keeps one Minister post for the Chief Minister's party. */
export function postLimits(kind: NegotiationElectionKind | undefined, rules?: NegotiationRules): PortfolioPackage {
  return {
    key: 0,
    big: (rules?.maxMinisters ?? MINISTER_COUNT) - 1,
    small: rules?.maxDeputies ?? DEPUTY_COUNT,
    independent: 0,
    regular: 0,
  };
}

/** Posts already promised in agreed (accepted) join deals. */
export function postsPromisedIn(offers: PostSource[]): PortfolioPackage {
  const total: PortfolioPackage = { key: 0, big: 0, small: 0, independent: 0, regular: 0 };
  for (const offer of offers) {
    if (offer.status !== "ACCEPTED" || offer.arrangement !== "JOIN") continue;
    const posts = promisedPosts(offer.terms);
    if (posts) for (const tier of POST_TIERS_ORDER) total[tier] += posts[tier];
  }
  return total;
}

/** What is still free to promise: each limit minus the posts in agreed deals. */
export function postsLeft(offers: PostSource[], kind: NegotiationElectionKind | undefined, rules?: NegotiationRules): PortfolioPackage {
  const limits = postLimits(kind, rules);
  const promised = postsPromisedIn(offers);
  const left = { ...limits };
  for (const tier of POST_TIERS_ORDER) left[tier] = Math.max(0, limits[tier] - promised[tier]);
  return left;
}

const POST_TIER_NAMES: Record<NegotiationElectionKind, Record<keyof PortfolioPackage, string>> = {
  LOK_SABHA: { key: "Key", big: "Big", small: "Small", independent: "MoS (Independent Charge)", regular: "Minister of State" },
  ASSEMBLY: { key: "Key", big: "Minister", small: "Deputy Minister", independent: "-", regular: "-" },
};

/** An error message when `asked` would take more of any post than is left, else null. */
export function postShortage(
  asked: PortfolioPackage,
  offers: PostSource[],
  kind: NegotiationElectionKind | undefined,
  rules?: NegotiationRules,
): string | null {
  const left = postsLeft(offers, kind, rules);
  const names = POST_TIER_NAMES[kind === "ASSEMBLY" ? "ASSEMBLY" : "LOK_SABHA"];
  for (const tier of POST_TIERS_ORDER) {
    if (asked[tier] > left[tier])
      return `Not enough posts left: ${asked[tier]} ${names[tier]} post${asked[tier] === 1 ? "" : "s"} asked, but only ${left[tier]} ${left[tier] === 1 ? "is" : "are"} still free after the deals already agreed.`;
  }
  return null;
}
/** What a party counters with when a proposal falls short: exactly enough to join. */
function aiCounterPackage(kind: NegotiationElectionKind | undefined, rules?: NegotiationRules): PortfolioPackage {
  const need = joinAcceptancePoints(rules ?? defaultRules("ASSEMBLY"));
  return buildPortfolioPackage(need, "ASSEMBLY", rules);
}

export function portfolioPackageValue(p: PortfolioPackage, kind: NegotiationElectionKind = "ASSEMBLY"): number {
  return p.big * MINISTER_POINTS + p.small * DEPUTY_POINTS;
}
export function portfolioPackageText(
  p: PortfolioPackage,
  deputyPrimeMinister = false,
  deputyTitle = "Deputy Chief Minister",
  kind: NegotiationElectionKind = "ASSEMBLY",
): string {
  return `Ministry package: ${p.big} Minister${p.big === 1 ? "" : "s"}; ${p.small} Deputy Minister${p.small === 1 ? "" : "s"}. Portfolio value: ${portfolioPackageValue(p, kind)} points. ${deputyTitle} post: ${deputyPrimeMinister ? "Yes" : "No"}.`;
}
/** The points written in an offer's terms (0 when the offer carries no package). */
export function portfolioPoints(terms: string): number {
  return Number(terms.match(/Portfolio value:\s*(\d+)/i)?.[1] ?? 0);
}
/**
 * A package worth exactly `points`: Ministers and Deputy Ministers only (4 and 2 points), capped at what the
 * cabinet holds.
 */
export function buildPortfolioPackage(
  points: number,
  kind: NegotiationElectionKind = "ASSEMBLY",
  rules?: NegotiationRules,
): PortfolioPackage {
  let left = Math.max(0, Math.round(points));
  // Ministers (4 points) and Deputy Ministers (2 points); points move in steps of 2, so an odd figure rounds down.
  let units = Math.floor(left / DEPUTY_POINTS);
  const maxDeputies = rules?.maxDeputies ?? STATE_TIER_COUNTS.small;
  const maxMinisters = rules?.maxMinisters ?? STATE_TIER_COUNTS.big;
  const deputies = Math.min(maxDeputies, Math.floor(units * 0.3));
  units -= deputies;
  const ministers = Math.min(maxMinisters, Math.floor(units / 2));
  units -= ministers * 2;
  const extraDeputies = Math.min(maxDeputies - deputies, units);
  return { key: 0, big: ministers, small: deputies + extraDeputies, independent: 0, regular: 0 };
}

function partyLabel(partyId: string): string {
  return (
    (partiesData.parties as Array<{ id: string; name: string }>).find(
      (party) => party.id === partyId,
    )?.name ?? partyId
  );
}

const RELATION_SCORE: Record<PoliticalRelationship, number> = {
  STRONG_ALLY: 0.35,
  FRIENDLY: 0.2,
  NEUTRAL: 0,
  UNDEFINED: 0,
  RIVAL: -0.4,
  STRONG_RIVAL: -0.6,
};
/** A supporter agrees when its score reaches this value. */
export const SUPPORT_ACCEPT_SCORE = 0.55;

export interface SupportDecision {
  accepted: boolean;
  note: string;
  score: number;
}

/**
 * A party's own decision on backing the player's bloc from outside, made the way a party decides a join
 * offer: by the party, not the player. It weighs
 *  - how friendly it is with the bloc's members (seat-weighted),
 *  - how close the bloc is to 272 (parties back a government that can actually be formed),
 *  - loyalty to its own alliance or its own chance of leading a government,
 *  - the 14-day deadline, which makes holdouts more willing,
 *  - a small seeded variation. It is fixed for a given party, bloc and day, so asking again the same day
 *    gives the same answer and re-proposing cannot be used as a reroll.
 */
interface SupportScore {
  score: number;
  relation: number;
  closeness: number;
  loyalty: number;
  ownIsBigger: boolean;
  own?: NegotiationTallyBloc;
  receiving: NegotiationTallyBloc;
}

/** How willing `partyId` is to back or join the bloc `receivingId` today (see decideOutsideSupport). */
function scoreSupport(
  overview: NegotiationOverview,
  save: NegotiationSave,
  partyId: string,
  receivingId: string,
  tally = getNegotiationBlocTally(overview, save),
): SupportScore | null {
  const receiving = tally.find((bloc) => bloc.id === receivingId);
  if (!receiving) return null;
  const own = tally.find((bloc) => bloc.parties.some((party) => party.partyId === partyId));
  const weight = receiving.parties.reduce((sum, member) => sum + member.seats, 0) || 1;
  const relation =
    receiving.parties.reduce((sum, member) => {
      const resolved = getPoliticalRelationship(
        partyId,
        member.partyId,
        relationContext(overview.rules),
      );
      return sum + member.seats * RELATION_SCORE[resolved.relationship];
    }, 0) / weight;
  const closeness = Math.min(1, receiving.seats / overview.rules.majority);
  // Holdouts soften as the 14 days run down, and a little more in the extension week.
  const pressure =
    Math.min(1, (save.day - 1) / (overview.rules.days - 1)) * 0.2 +
    (save.day > overview.rules.days ? 0.05 : 0);
  const hasOwnAlliance = (own?.parties.length ?? 0) > 1;
  const ownIsBigger = Boolean(own && own.id !== receiving.id && own.seats > receiving.seats);
  const loyalty = (hasOwnAlliance ? -0.15 : 0) + (ownIsBigger ? -0.2 : 0);
  const jitter =
    (randomFor(hashSeed(`${save.gameId}:support:${partyId}:${receiving.id}:${save.day}`))() - 0.5) *
    0.12;
  return {
    score: 0.2 + relation + 0.45 * closeness + pressure + loyalty + jitter,
    relation,
    closeness,
    loyalty,
    ownIsBigger,
    own,
    receiving,
  };
}

export function decideOutsideSupport(
  overview: NegotiationOverview,
  save: NegotiationSave,
  supporterPartyId: string,
): SupportDecision {
  const label = partyLabel(supporterPartyId);
  const playerBloc = getNegotiationBlocTally(overview, save).find((bloc) => bloc.isPlayerBloc);
  const detail = playerBloc ? scoreSupport(overview, save, supporterPartyId, playerBloc.id) : null;
  if (!detail) return { accepted: false, score: 0, note: `${label} sees no government to back.` };
  const { score, relation, closeness, loyalty, ownIsBigger, own, receiving } = detail;
  const accepted = score >= SUPPORT_ACCEPT_SCORE;
  if (accepted)
    return {
      accepted,
      score,
      note: `${label} will back ${receiving.name} from outside. It stays out of the ministry and supports the government in the House.`,
    };
  const reason =
    loyalty <= -0.15 && relation < 0.2
      ? ownIsBigger
        ? `it sees a better chance of leading a government around ${own?.name}`
        : `it prefers to stay with ${own?.name}`
      : closeness < 0.7
        ? `it does not yet believe ${receiving.name} can reach a majority`
        : relation <= 0
          ? "it sees too little common ground"
          : "it is not ready to commit yet";
  return {
    accepted,
    score,
    note: `${label} declined to extend outside support: ${reason}. Its view may change as the deadline nears or your bloc grows.`,
  };
}

/**
 * Whether the player sends proposals. Everyone does, an independent player included: the independent
 * player can offer ministries to other parties and alliances, and still receives offers from them.
 */
export function playerNegotiates(overview: NegotiationOverview, _save?: NegotiationSave): boolean {
  return overview.scenario !== "NO_NEGOTIATION_REQUIRED";
}

/**
 * The player's proposal, answered by the other side straight away:
 *  - JOIN with a party: it joins the player's bloc when the package is worth enough, otherwise it counters;
 *  - JOIN with an alliance, front or coalition: the two merge (the larger name survives, NDA/INDIA keep theirs);
 *  - OUTSIDE_SUPPORT (single parties only): accepted or declined by the party's own decision.
 * The package is what the player offers in ministries, plus the Deputy PM / Deputy CM post.
 */
export function submitNegotiationOffer(
  save: NegotiationSave,
  overview: NegotiationOverview,
  bloc: NegotiationBloc,
  arrangement: NegotiationArrangement,
  terms: string,
): NegotiationSave {
  const rules = rulesOf(save, overview);
  const wholeBloc = !bloc.id.startsWith("PARTY:");
  const askMode = isAskingAlliance(overview, save, wholeBloc);
  if (arrangement === "OUTSIDE_SUPPORT" && wholeBloc && !askMode)
    throw new Error("Outside support is asked of a single party. To work with an alliance, offer it a merger.");
  // A proposal to a party that had approached the player replaces its own request.
  if (!wholeBloc)
    save = {
      ...save,
      offers: save.offers.map((o) =>
        o.id === `REQUEST-${bloc.partyIds[0]}` && (o.status === "OFFERED" || o.status === "COUNTERED")
          ? { ...o, status: "REJECTED" as const, responseNote: "Replaced by your own proposal.", updatedAt: new Date().toISOString() }
          : o,
      ),
    };
  if (askMode) return submitAskToAlliance(save, overview, bloc, arrangement, terms);
  if (!wholeBloc && arrangement === "JOIN" && rules.kind !== "ASSEMBLY" && bloc.seats <= TINY_PARTY_SEATS) {
    const mineSeats = getNegotiationBlocTally(overview, save).find((item) => item.isPlayerBloc)?.seats ?? 0;
    const tiny = { seats: bloc.seats, pivotal: decidesGovernment(rules, mineSeats, bloc.seats) };
    if (!withinTinyLimit(terms, tiny)) {
      const limit = tinyPostLimits(tiny.seats).max;
      throw new Error(
        `${partyLabel(bloc.partyIds[0] ?? bloc.name)} has ${tiny.seats} seat${tiny.seats === 1 ? "" : "s"}, so it can be offered at most ${limit} post${limit === 1 ? "" : "s"}${tiny.pivotal ? " (one of them a Big ministry, since its seats decide the government)" : ", all Small ministries or lower"}, and not the ${rules.deputyTitle} post.`,
      );
    }
  }
  if (
    save.offers.some(
      (o) => o.targetBlocId === bloc.id && o.arrangement === arrangement && o.status === "ACCEPTED",
    )
  )
    throw new Error(`${bloc.name} has already agreed to this arrangement.`);
  if (arrangement === "JOIN") {
    // The cabinet has only so many posts: deals already agreed take theirs first.
    const wanted = promisedPosts(terms);
    const shortage = wanted ? postShortage(wanted, save.offers, rules.kind, rules) : null;
    if (shortage) throw new Error(shortage);
  }
  const created = createNegotiationOffer(save, bloc, arrangement, terms);
  const index = created.offers.length - 1;
  const offer = created.offers[index];
  const now = new Date().toISOString();
  const label = wholeBloc ? bloc.name : partyLabel(bloc.partyIds[0] ?? bloc.name);
  let decided: NegotiationOffer;
  if (arrangement === "JOIN") {
    const offered =
      portfolioPoints(terms) +
      (/Deputy (?:Prime|Chief) Minister post:\s*Yes/i.test(terms) ? deputyPostPoints(rules) : 0);
    const mineSeats = getNegotiationBlocTally(overview, save).find((item) => item.isPlayerBloc)?.seats ?? 0;
    const price = wholeBloc ? joinAcceptancePoints(rules) : partyJoinPrice(rules, bloc.seats, mineSeats);
    const counter =
      !wholeBloc && price < joinAcceptancePoints(rules)
        ? buildPortfolioPackage(price, rules.kind, rules)
        : aiCounterPackage(rules.kind, rules);
    decided =
      offered >= satisfiedAt(price)
        ? {
            ...offer,
            joinPrice: price,
            status: "ACCEPTED",
            responseNote: `${label} is satisfied with the proposed package and accepted the offer.`,
            updatedAt: now,
          }
        : {
            ...offer,
            joinPrice: price,
            status: "COUNTERED",
            counterTerms: portfolioPackageText(
              counter,
              false,
              rules.deputyTitle,
              rules.kind,
            ),
            responseNote: `${label} reviewed your proposal and requests a revised portfolio package.`,
            updatedAt: now,
          };
  } else {
    const decision = decideOutsideSupport(overview, created, bloc.partyIds[0] ?? "");
    decided = {
      ...offer,
      status: decision.accepted ? "ACCEPTED" : "REJECTED",
      responseNote: decision.note,
      updatedAt: now,
    };
  }
  const verdict =
    decided.status === "ACCEPTED"
      ? "accepted"
      : decided.status === "REJECTED"
        ? "declined"
        : "answered with a counter-offer";
  return persistNegotiationSave({
    ...created,
    offers: created.offers.map((item, i) => (i === index ? decided : item)),
    events: [
      ...(created.events ?? []),
      {
        day: save.day,
        kind: "PLAYER" as const,
        text: wholeBloc
          ? `You proposed a merger with ${label}. ${label} ${verdict}.`
          : `You proposed ${arrangement === "JOIN" ? "that" : "outside support from"} ${label}${arrangement === "JOIN" ? " join your bloc" : ""}. ${label} ${verdict}.`,
      },
    ].slice(-EVENT_LOG_LIMIT),
  });
}

// ---------------------------------------------------------------------------
// Lok Sabha: an independent player asks an alliance for posts, or backs it from outside
// ---------------------------------------------------------------------------

/** Posts plus the Deputy PM post, in points, as written in an offer's terms. */
function askedPoints(terms: string, rules: NegotiationRules): number {
  return (
    portfolioPoints(terms) +
    (/Deputy (?:Prime|Chief) Minister post:\s*Yes/i.test(terms) ? deputyPostPoints(rules) : 0)
  );
}

/** True when the player stands alone and approaches a whole alliance: the player then asks for posts. */
function isAskingAlliance(
  overview: NegotiationOverview,
  save: NegotiationSave,
  wholeBloc: boolean,
): boolean {
  if (!wholeBloc || overview.rules.kind === "ASSEMBLY" || overview.scenario !== "PLAYER_INDEPENDENT")
    return false;
  const player = overview.playerPartyId;
  if (save.outsideSupport?.[player]) return false;
  const mine = getNegotiationBlocTally(overview, save).find((bloc) =>
    bloc.parties.some((party) => party.partyId === player),
  );
  return Boolean(mine && mine.parties.length === 1);
}

/** The most posts an alliance will give a party of this size, in points. */
function allianceCeiling(rules: NegotiationRules, blocSeats: number, playerSeats: number): number {
  const scale = rules.portfolioPoints / TOTAL_PORTFOLIO_POINTS;
  const share = Math.round((rules.portfolioPoints * playerSeats) / (blocSeats + playerSeats));
  const spare = Math.min(Math.round(40 * scale), Math.max(Math.max(2, Math.round(4 * scale)), share));
  return Math.min(Math.round(60 * scale), Math.max(spare + 1, Math.ceil(spare * 1.3)));
}

function submitAskToAlliance(
  save: NegotiationSave,
  overview: NegotiationOverview,
  bloc: NegotiationBloc,
  arrangement: NegotiationArrangement,
  terms: string,
): NegotiationSave {
  const rules = rulesOf(save, overview);
  const player = overview.playerPartyId;
  const created = createNegotiationOffer(save, bloc, arrangement, terms);
  const index = created.offers.length - 1;
  const now = new Date().toISOString();
  const tally = getNegotiationBlocTally(overview, save);
  const target = tally.find((item) => item.id === bloc.id);
  const members = target?.parties ?? bloc.partyIds.map((partyId) => ({ partyId, seats: 0 }));
  const welcome = blocWelcomes(player, members, target?.convenerPartyId ?? bloc.convenerPartyId);
  const label = bloc.name;
  const blocSeats = target?.seats ?? bloc.seats;
  let decided: NegotiationOffer = { ...created.offers[index], playerAsks: true, updatedAt: now };
  if (!welcome.ok) {
    decided = {
      ...decided,
      status: "REJECTED",
      responseNote: `${label} will not work with your party: it includes ${welcome.blocked.map(partyLabel).join(", ")}, with whom you are at odds.`,
    };
  } else if (arrangement === "OUTSIDE_SUPPORT") {
    const ok = (blocSeats + overview.playerPartySeats) / rules.majority >= 0.7;
    decided = ok
      ? {
          ...decided,
          status: "ACCEPTED",
          responseNote: `${label} welcomes your outside support. You stay out of the ministry and back the government in the House.`,
        }
      : {
          ...decided,
          status: "REJECTED",
          responseNote: `${label} does not yet see a path to ${rules.majority} seats with your support and declined. Its view may change as it grows.`,
        };
  } else {
    const tiny =
      overview.playerPartySeats <= TINY_PARTY_SEATS
        ? { seats: overview.playerPartySeats, pivotal: decidesGovernment(rules, blocSeats, overview.playerPartySeats) }
        : undefined;
    const best = tiny ? tinyBestPackage(tiny.seats, tiny.pivotal, rules.kind) : undefined;
    const ceiling = best
      ? portfolioPackageValue(best, rules.kind)
      : allianceCeiling(rules, blocSeats, overview.playerPartySeats);
    const asked = askedPoints(terms, rules);
    const fine = tiny ? withinTinyLimit(terms, tiny) : asked <= ceiling;
    decided = fine
      ? {
          ...decided,
          ceilingPoints: ceiling,
          tiny,
          status: "ACCEPTED",
          responseNote: `${label} agreed to give you the posts you asked for. You will become its convener when the day advances.`,
        }
      : {
          ...decided,
          ceilingPoints: ceiling,
          tiny,
          status: "COUNTERED",
          counterTerms: portfolioPackageText(
            best ?? buildPortfolioPackage(ceiling, rules.kind, rules),
            false,
            rules.deputyTitle,
            rules.kind,
          ),
          responseNote: tiny
            ? rules.kind === "ASSEMBLY"
              ? `${label} will give a party of your size at most ${tinyPostLimits(tiny.seats).max} Minister post${tinyPostLimits(tiny.seats).max === 1 ? "" : "s"}, and not the ${rules.deputyTitle} post. Accept that, or counter again.`
              : tiny.pivotal
              ? `${label} needs your ${tiny.seats === 1 ? "seat" : "seats"} to govern, but a party of your size holds at most ${tinyPostLimits(tiny.seats).max} post${tinyPostLimits(tiny.seats).max === 1 ? "" : "s"}, one of them a Big ministry, and cannot have the ${rules.deputyTitle} post. Accept that, or counter again.`
              : `${label} will give a party of your size at most ${tinyPostLimits(tiny.seats).max} Small ministr${tinyPostLimits(tiny.seats).max === 1 ? "y" : "ies"} or lower posts, and not the ${rules.deputyTitle} post. Accept that, or counter again.`
            : `${label} cannot give that much. It can offer ${ceiling} points of posts. Accept that, or counter again.`,
        };
  }
  const verdict =
    decided.status === "ACCEPTED" ? "agreed" : decided.status === "REJECTED" ? "declined" : "answered with a counter-offer";
  return persistNegotiationSave({
    ...created,
    offers: created.offers.map((item, i) => (i === index ? decided : item)),
    events: [
      ...(created.events ?? []),
      {
        day: save.day,
        kind: "PLAYER" as const,
        text: `You asked ${label} to ${arrangement === "JOIN" ? "take you in for posts" : "accept your outside support"}. ${label} ${verdict}.`,
      },
    ].slice(-EVENT_LOG_LIMIT),
  });
}

/** An offer that moves the player's party: one an alliance sent, or one the player asked for. */
function movesPlayer(offer: NegotiationOffer): boolean {
  return offer.id.startsWith("INCOMING-") || Boolean(offer.playerAsks);
}

// ---------------------------------------------------------------------------
// Lok Sabha: parties approach the leader of a bloc
// ---------------------------------------------------------------------------

/** Whether the player leads a bloc that other parties can ask to join or back. */
export function playerLeadsBloc(overview: NegotiationOverview, save?: NegotiationSave): boolean {
  if (overview.rules.kind === "ASSEMBLY" || overview.scenario === "NO_NEGOTIATION_REQUIRED") return false;
  const bloc = getNegotiationBlocTally(overview, save).find((item) => item.isPlayerBloc);
  if (!bloc) return false;
  return overview.scenario !== "PLAYER_INDEPENDENT" || bloc.parties.length > 1;
}

const isRequest = (offer: NegotiationOffer) => offer.id.startsWith("REQUEST-");
const isOpen = (offer: NegotiationOffer) => offer.status === "OFFERED" || offer.status === "COUNTERED";
const MAX_OPEN_REQUESTS = 4;

/**
 * Standalone parties outside the player's bloc approach its leader: most ask to join in return for posts,
 * the rest offer outside support. Requests from parties that have since gone elsewhere are withdrawn.
 * The first batch is made when the talks open (`initial`); later, each day a few more may come.
 */
export function createPartyRequests(
  save: NegotiationSave,
  overview: NegotiationOverview,
  options: { initial?: boolean } = {},
): NegotiationSave {
  if (save.completed || !playerLeadsBloc(overview, save)) return save;
  const rules = rulesOf(save, overview);
  const tally = getNegotiationBlocTally(overview, save);
  const mine = tally.find((bloc) => bloc.isPlayerBloc);
  if (!mine) return save;
  const now = new Date().toISOString();
  const events = [...(save.events ?? [])];
  const standalone = new Set(
    tally.filter((bloc) => bloc.parties.length === 1 && !bloc.isPlayerBloc).map((bloc) => bloc.parties[0].partyId),
  );
  let offers = save.offers.map((offer) => {
    if (!isRequest(offer) || !isOpen(offer) || standalone.has(offer.targetPartyIds[0])) return offer;
    events.push({
      day: save.day,
      kind: "DECLINE",
      text: `${offer.targetName} went elsewhere and withdrew its offer to you.`,
    });
    return { ...offer, status: "REJECTED" as const, responseNote: `${offer.targetName} went elsewhere.`, updatedAt: now };
  });
  let open = offers.filter((offer) => isRequest(offer) && isOpen(offer)).length;
  const memberIds = mine.parties.map((party) => party.partyId);
  const scale = rules.portfolioPoints / TOTAL_PORTFOLIO_POINTS;
  const candidates = tally
    .filter((bloc) => bloc.parties.length === 1 && !bloc.isPlayerBloc && bloc.seats > 0)
    .map((bloc) => bloc.parties[0])
    .filter((party) => !offers.some((offer) => offer.id === `REQUEST-${party.partyId}`))
    .filter((party) => checkNegotiationCompatibility(memberIds, [party.partyId], rules).compatible)
    .sort((a, b) => b.seats - a.seats || a.partyId.localeCompare(b.partyId));
  for (const party of candidates) {
    if (open >= MAX_OPEN_REQUESTS) break;
    const draw = randomFor(hashSeed(`${save.gameId}:req:${party.partyId}:${options.initial ? 0 : save.day}`));
    if (draw() >= (options.initial ? 0.6 : 0.3)) continue;
    const relation = scoreSupport(overview, save, party.partyId, mine.id, tally)?.relation ?? 0;
    const join = relation >= 0.15 && draw() < 0.7;
    const label = partyLabel(party.partyId);
    const price = partyJoinPrice(rules, party.seats, mine.seats);
    const share = Math.round((rules.portfolioPoints * party.seats) / (mine.seats + party.seats));
    const tiny =
      party.seats <= TINY_PARTY_SEATS
        ? { seats: party.seats, pivotal: decidesGovernment(rules, mine.seats, party.seats) }
        : undefined;
    // A tiny party asks for a post or two; a larger one asks for its share, never below the join price.
    const askPackage = tiny
      ? tinyAssuredPackage(party.seats, tiny.pivotal, rules.kind)
      : buildPortfolioPackage(Math.min(Math.round(40 * scale), Math.max(price, share)), rules.kind, rules);
    const ask = portfolioPackageValue(askPackage, rules.kind);
    offers = [
      ...offers,
      {
        id: `REQUEST-${party.partyId}`,
        targetBlocId: `PARTY:${party.partyId}`,
        targetName: label,
        targetPartyIds: [party.partyId],
        arrangement: join ? "JOIN" : "OUTSIDE_SUPPORT",
        round: 1,
        status: "OFFERED",
        askedPoints: join ? ask : undefined,
        tiny,
        terms: join
          ? `${label} (${party.seats} seats) asks to join ${mine.name}. ${portfolioPackageText(askPackage, false, rules.deputyTitle, rules.kind)}`
          : `${label} (${party.seats} seats) offers ${mine.name} outside support without formal membership. No ministry or MoS positions are included.`,
        createdAt: now,
        updatedAt: now,
      },
    ];
    open += 1;
    events.push({ day: save.day, kind: "APPROACH", text: `${label} has approached you with an offer.` });
  }
  return persistNegotiationSave({ ...save, offers, events: events.slice(-EVENT_LOG_LIMIT), requestsSeeded: true });
}

// ---------------------------------------------------------------------------
// An independent player is approached by alliances and fronts
// ---------------------------------------------------------------------------

/** A bloc this size (a quarter of the majority mark) or one of the two largest is a serious contender. */
export const INCOMING_MIN_BLOC_SEATS = Math.ceil(MAJORITY_MARK / 4);

const pairCache = new Map<string, boolean>();
function pairCompatible(a: string, b: string): boolean {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  let value = pairCache.get(key);
  if (value === undefined) {
    value = checkNegotiationCompatibility([a], [b]).compatible;
    pairCache.set(key, value);
  }
  return value;
}

/**
 * Whether a bloc would take `partyId` in. A bloc is not shut to a party because one small member
 * dislikes it: it welcomes the party unless that party is at odds with the bloc's convener (or, with no
 * convener given, its largest member) or with more than a quarter of its seats.
 */
export function blocWelcomes(
  partyId: string,
  members: Array<{ partyId: string; seats: number }>,
  convenerPartyId?: string,
): { ok: boolean; blocked: string[] } {
  const total = members.reduce((sum, member) => sum + member.seats, 0) || 1;
  const leaderId = convenerPartyId ?? members.slice().sort((a, b) => b.seats - a.seats)[0]?.partyId;
  const blocked = members.filter((member) => !pairCompatible(partyId, member.partyId));
  const blockedSeats = blocked.reduce((sum, member) => sum + member.seats, 0);
  const leaderBlocked = Boolean(
    leaderId && leaderId !== partyId && !pairCompatible(partyId, leaderId),
  );
  const names = blocked.map((member) => member.partyId);
  if (leaderBlocked && leaderId && !names.includes(leaderId)) names.push(leaderId);
  return { ok: !leaderBlocked && blockedSeats / total <= 0.25, blocked: names };
}

/**
 * The coalition the player belongs to that they may name, so the page can offer to rename it.
 * Lok Sabha: only one an independent player built from scratch. State Assembly: any coalition of two or more
 * parties the player sits in, including one formed by joining an existing alliance, except NDA and INDIA,
 * which keep their names. `ownBuilt` is true when the player built it and leads it.
 */
export function getPlayerCoalition(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): { id: string; name: string; parties: string[]; seats: number; ownBuilt: boolean; leaderPartyId?: string } | null {
  const origin = overview.partyRows.find((row) => row.partyId === overview.playerPartyId)?.allianceId;
  const assembly = overview.rules.kind === "ASSEMBLY";
  if (!assembly && overview.scenario !== "PLAYER_INDEPENDENT") return null;
  const bloc = getNegotiationBlocTally(overview, save).find(
    (item) =>
      item.isPlayerBloc &&
      item.parties.length > 1 &&
      (assembly ? !isFlagshipBloc(item.name) : item.id === origin),
  );
  return bloc
    ? {
        id: bloc.id,
        name: bloc.name,
        parties: bloc.parties.map((party) => party.partyId),
        seats: bloc.seats,
        ownBuilt: overview.scenario === "PLAYER_INDEPENDENT" && bloc.id === origin,
        leaderPartyId: bloc.primeMinisterPartyId,
      }
    : null;
}

/** The player names the coalition they lead. NDA and INDIA are reserved, and so is any name another bloc already uses. */
export function nameCoalition(
  save: NegotiationSave,
  overview: NegotiationOverview,
  rawName: string,
): NegotiationSave {
  const coalition = getPlayerCoalition(overview, save);
  if (!coalition) throw new Error("You can name your coalition once other parties have joined you.");
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40)
    throw new Error("A coalition name needs 2 to 40 characters.");
  if (RESERVED_COALITION_NAMES.includes(name.toLowerCase()))
    throw new Error("NDA and INDIA are reserved for those alliances. Choose another name.");
  const taken = getNegotiationBlocTally(overview, save).some(
    (bloc) => bloc.id !== coalition.id && bloc.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error(`Another alliance is already called ${name}.`);
  const assignments = { ...(save.partyAssignments ?? {}) };
  for (const [partyId, to] of Object.entries(assignments))
    if (to.id === coalition.id) assignments[partyId] = { id: to.id, name };
  return persistNegotiationSave({
    ...save,
    partyAssignments: assignments,
    blocNames: { ...(save.blocNames ?? {}), [coalition.id]: name },
    events: [
      ...(save.events ?? []),
      { day: save.day, kind: "PLAYER" as const, text: `You named your coalition ${name}.` },
    ].slice(-EVENT_LOG_LIMIT),
  });
}

/**
 * The alliances, fronts and parties that approach an independent player: every serious contender to
 * govern (a quarter of the majority mark, or one of the three largest). A bloc that would take the player
 * in may ask to join or for outside support; one with a party the player is at odds with can only ask
 * for outside support (`joinable: false`), and the player decides. Pass the save to follow the blocs as they grow during the 14 days; once the player has
 * joined or backed a bloc, nobody else approaches.
 */
export function getIncomingOfferBlocs(
  overview: NegotiationOverview,
  save?: NegotiationSave,
): NegotiationBloc[] {
  const tally = getNegotiationBlocTally(overview, save);
  const player = overview.playerPartyId;
  const playerGroup = tally.find((bloc) => bloc.parties.some((party) => party.partyId === player));
  if (!playerGroup || playerGroup.parties.length > 1 || save?.outsideSupport?.[player]) return [];
  const candidates = tally.filter(
    (bloc) => bloc.id !== playerGroup.id && bloc.seats < overview.rules.majority,
  );
  const serious = candidates.filter(
    (bloc) => bloc.seats >= Math.ceil(overview.rules.majority / 4) || tally.indexOf(bloc) < 3,
  );
  // A bloc with a party the player is at odds with (a main rival such as INC or AITC for BJP) does not approach the
  // player at all, not even for outside support, and the player cannot approach it either.
  const welcoming = (bloc: NegotiationTallyBloc) => blocWelcomes(player, bloc.parties, bloc.convenerPartyId).ok;
  const pool = serious.length ? serious : candidates.slice(0, 2);
  return pool.filter(welcoming).map((bloc) => ({
    id: bloc.id,
    name: bloc.name,
    partyIds: bloc.parties.map((party) => party.partyId),
    seats: bloc.seats,
    isPlayerBloc: false,
    // A bloc with a party the player is at odds with cannot take the player in, but it can still ask for outside support.
    joinable: blocWelcomes(player, bloc.parties, bloc.convenerPartyId).ok,
    convenerPartyId: bloc.convenerPartyId,
  }));
}

/** Most a bloc will concede when the player asks for more than it first offered. */
function incomingCeiling(offer: NegotiationOffer, rules: NegotiationRules): number {
  if (offer.ceilingPoints !== undefined) return offer.ceilingPoints;
  const offered = portfolioPoints(offer.terms);
  const cap = Math.round((60 * rules.portfolioPoints) / TOTAL_PORTFOLIO_POINTS);
  return Math.min(cap, Math.max(offered + 1, Math.ceil(offered * 1.3)));
}

function buildIncomingOffer(
  save: NegotiationSave,
  bloc: NegotiationBloc,
  overview: NegotiationOverview,
  now: string,
): NegotiationOffer {
  const arrangement: NegotiationArrangement =
    bloc.joinable !== false && randomFor(hashSeed(`${save.gameId}:incoming:${bloc.id}`))() < 0.8
      ? "JOIN"
      : "OUTSIDE_SUPPORT";
  const scale = overview.rules.portfolioPoints / TOTAL_PORTFOLIO_POINTS;
  const points = Math.min(
    Math.round(40 * scale),
    Math.max(
      Math.max(2, Math.round(4 * scale)),
      Math.round(
        (overview.rules.portfolioPoints * overview.playerPartySeats) /
          (bloc.seats + overview.playerPartySeats),
      ),
    ),
  );
  const seatsOf = new Map(overview.partyRows.map((row) => [row.partyId, row.seats]));
  const blocked = blocWelcomes(
    overview.playerPartyId,
    bloc.partyIds.map((partyId) => ({ partyId, seats: seatsOf.get(partyId) ?? 0 })),
    bloc.convenerPartyId,
  ).blocked;
  const caveat = blocked.length
    ? bloc.joinable === false
      ? ` It includes ${blocked.map(partyLabel).join(", ")}, with whom your party is at odds, so it is not asking you to join. It only needs your support from outside to reach a majority. The decision is yours.`
      : ` Note: it includes ${blocked.map(partyLabel).join(", ")}, with whom your party is at odds.`
    : "";
  return {
    id: `INCOMING-${bloc.id}`,
    targetBlocId: bloc.id,
    targetName: bloc.name,
    targetPartyIds: [...bloc.partyIds],
    arrangement,
    round: 1,
    status: "OFFERED",
    terms:
      (arrangement === "JOIN"
        ? `${bloc.name} (${bloc.seats} seats) invites your party to formally join its alliance/front. ${portfolioPackageText(buildPortfolioPackage(points, overview.rules.kind, overview.rules), false, overview.rules.deputyTitle, overview.rules.kind)}`
        : `${bloc.name} (${bloc.seats} seats) asks your party for outside support without formal membership. No ministry or MoS positions are included.`) +
      caveat,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Every serious bloc that would take the independent player in approaches at the same time. About 80%
 * ask the player to join formally, with a ministry package sized to the player's share of the combined
 * seats; the rest ask for outside support. Which does which is fixed per game, so reloading the page
 * never changes the offers.
 */
export function createSimultaneousIncomingOffers(
  save: NegotiationSave,
  blocs: NegotiationBloc[],
  overview: NegotiationOverview,
): NegotiationSave {
  if (save.offers.length || save.completed || !blocs.length) return save;
  const now = new Date().toISOString();
  const events = blocs.map((bloc) => ({
    day: save.day,
    kind: "APPROACH" as const,
    text: `${bloc.name} has approached your party with an offer.`,
  }));
  return persistNegotiationSave({
    ...save,
    offers: blocs.map((bloc) => buildIncomingOffer(save, bloc, overview, now)),
    events: [...(save.events ?? []), ...events],
  });
}

/**
 * Called each day for an independent player: withdraws offers from blocs that no longer exist as they
 * were (they merged into a bigger bloc) and lets blocs that have grown into serious contenders, and had
 * not approached yet, make their offer (a seeded 40% chance a day).
 */
function refreshIncomingOffers(
  save: NegotiationSave,
  overview: NegotiationOverview,
): NegotiationSave {
  if (overview.scenario !== "PLAYER_INDEPENDENT" || save.completed) return save;
  const now = new Date().toISOString();
  const tally = getNegotiationBlocTally(overview, save);
  const live = new Set(tally.map((bloc) => bloc.id));
  const events = [...(save.events ?? [])];
  let offers = save.offers.map((offer) => {
    const open = offer.status === "OFFERED" || offer.status === "COUNTERED";
    if (!movesPlayer(offer) || !open || live.has(offer.targetBlocId)) return offer;
    events.push({
      day: save.day,
      kind: "DECLINE",
      text: `${offer.targetName} merged into a larger bloc and withdrew its offer.`,
    });
    return {
      ...offer,
      status: "REJECTED" as const,
      responseNote: `${offer.targetName} merged into a larger bloc and withdrew its offer.`,
      updatedAt: now,
    };
  });
  const settled = offers.some(
    (offer) => movesPlayer(offer) && offer.status === "ACCEPTED",
  );
  if (!settled) {
    for (const bloc of getIncomingOfferBlocs(overview, save)) {
      if (offers.some((offer) => offer.targetBlocId === bloc.id)) continue;
      if (randomFor(hashSeed(`${save.gameId}:late:${bloc.id}:${save.day}`))() >= 0.4) continue;
      offers = [...offers, buildIncomingOffer(save, bloc, overview, now)];
      events.push({
        day: save.day,
        kind: "APPROACH",
        text: `${bloc.name} has approached your party with an offer.`,
      });
    }
  }
  return { ...save, offers, events };
}
