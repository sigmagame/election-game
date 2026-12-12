/**
 * Lok Sabha counting rounds: how many rounds each parliamentary constituency's count takes.
 *
 * The rule:
 *  1. A polling station holds at most 2,000 registered voters, so an assembly segment has
 *     ceil(registered electors / 2000) polling stations.
 *  2. Each assembly segment of the constituency has its own counting arrangement of 15 tables. Every round
 *     a table counts one polling station, so a segment needs ceil(polling stations / 15) rounds.
 *     The next whole number is always used: a segment that works out at 14.2 rounds takes 15.
 *  3. The segments count side by side, so the constituency finishes when its slowest segment does:
 *     rounds = the largest segment's rounds. There is no upper limit on rounds.
 *  4. A seat with no assembly segments in the data (some union territories) counts as one segment.
 *
 * Registered electors are what is counted, because the data is collected station by station: unvoted
 * people are never held in one station.
 */
import seatData from "@/data/lok-sabha-constituencies-2024.json";
import segmentData from "@/data/lok-sabha-segments-2024.json";

export const MAX_VOTERS_PER_STATION = 2000;
/** Counting tables in each assembly segment: polling stations counted per round. */
export const STATIONS_PER_ROUND = 15;

export interface CountingPlan {
  /** Polling stations in the parliamentary constituency (all its assembly segments together). */
  stations: number;
  /** Rounds the count takes (at least 1): the slowest assembly segment decides. */
  rounds: number;
  /** Polling stations counted in each round, in order, across all segments. Adds up to `stations`. */
  stationsInRound: number[];
}

/** Polling stations of an area with this many registered electors. */
export function pollingStationsFor(registeredElectors: number): number {
  return Math.max(1, Math.ceil(registeredElectors / MAX_VOTERS_PER_STATION));
}

/** Rounds an assembly segment with this many polling stations needs. */
export function roundsFor(stations: number): number {
  return Math.max(1, Math.ceil(stations / STATIONS_PER_ROUND));
}

/** Polling stations of each assembly segment of a Lok Sabha seat (empty when the data has none). */
export function segmentStationsFor(seatId: string): number[] {
  return (segmentData as Record<string, number[]>)[seatId] ?? [];
}

/**
 * The full counting plan of one seat. `segmentStations` lists the polling stations of each assembly
 * segment; without it the whole constituency counts as one segment.
 */
export function countingPlanFor(registeredElectors: number, segmentStations: number[] = []): CountingPlan {
  const segments = segmentStations.length ? segmentStations : [pollingStationsFor(registeredElectors)];
  const stations = segments.reduce((a, b) => a + b, 0);
  const rounds = Math.max(...segments.map(roundsFor));
  // In round r (counting from 0) each segment counts up to 15 of its stations that are still to be counted.
  const stationsInRound = Array.from({ length: rounds }, (_, r) =>
    segments.reduce((sum, s) => sum + Math.min(STATIONS_PER_ROUND, Math.max(0, s - r * STATIONS_PER_ROUND)), 0),
  );
  return { stations, rounds, stationsInRound };
}

interface SeatRow {
  id: string;
  registeredElectors: number;
}

/** Counting plans for every seat in the data file, keyed by constituency id. */
export function buildCountingPlans(): Record<string, CountingPlan> {
  const rows = (seatData as unknown as { constituencies: SeatRow[] }).constituencies;
  return Object.fromEntries(rows.map((row) => [row.id, countingPlanFor(row.registeredElectors, segmentStationsFor(row.id))]));
}

/** The highest round count of any seat: the length of the counting day. */
export function longestCount(plans: Record<string, CountingPlan>): number {
  return Math.max(...Object.values(plans).map((plan) => plan.rounds));
}
