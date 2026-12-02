/** Party colours and symbol files. Symbols live in public/symbols/<key>.png. */
const COLORS: Record<string, string> = {
  "aap": "#0072B0",
  "agp": "#99CCFF",
  "aiadmk": "#009933",
  "aimim": "#0C6B4B",
  "ainrc": "#89C27A",
  "aitc": "#20C646",
  "aiudf": "#0A8612",
  "ajsu": "#6827B5",
  "bjd": "#70A548",
  "bjp": "#FF9933",
  "brs": "#F84996",
  "bsp": "#22409A",
  "cpi": "#F50222",
  "cpm": "#CC0D0D",
  "dmk": "#FA2223",
  "inc": "#00BFFF",
  "iuml": "#006600",
  "jd-s": "#02865A",
  "jd-u": "#003366",
  "jknc": "#FF0000",
  "jmm": "#337316",
  "jsp": "#E8232A",
  "ljp": "#5B006A",
  "mnf": "#2E5694",
  "ncp": "#FFC0CB",
  "ncp-sp": "#0029B0",
  "npf": "#1717CC",
  "npp": "#F5AD00",
  "ntk": "#B31818",
  "pdp": "#058532",
  "pmk": "#FFD700",
  "rjd": "#056D05",
  "rld": "#006400",
  "sad": "#0F204A",
  "sdf": "#FFD500",
  "shs": "#E37405",
  "skm": "#ED1E26",
  "sp": "#FF2222",
  "ssubt": "#FD7D24",
  "tdp": "#FFED00",
  "tipra": "#FFDD00",
  "ysrcp": "#1569C7",
  "zpm": "#FFF700",
};

export function partyKey(partyId: string) {
  return partyId.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function partyColor(partyId: string) {
  return COLORS[partyKey(partyId)] ?? "#64748B";
}

export function partySymbolSrc(partyId: string) {
  return `/symbols/${partyKey(partyId)}.png`;
}

/**
 * Colour of an alliance or front. A colour the player chose wins; otherwise BJP or INC
 * (whichever has more seats if both are present) lends its colour, otherwise the colour
 * of the member party with the most seats.
 */
export function allianceColor(parties: Array<{ name: string; seats: number }>, chosen?: string | null) {
  if (chosen) return chosen;
  const anchors = parties.filter((p) => ["bjp", "inc"].includes(partyKey(p.name))).sort((a, b) => b.seats - a.seats);
  const lead = anchors[0] ?? [...parties].sort((a, b) => b.seats - a.seats)[0];
  return lead ? partyColor(lead.name) : "#64748B";
}

/**
 * Colour of an alliance or front shown in a poll, tally or map, the same on every screen. N.D.A and I.N.D.I.A always
 * use the national rule (BJP's saffron, INC's blue). The player's own alliance uses the colour the player chose, or
 * their party's. Any other group takes the colour of the member party contesting the most seats.
 */
export function blocColor(
  name: string,
  members: string[],
  opts: { isPlayer?: boolean; playerPartyId?: string; playerColor?: string; contested?: Record<string, number> } = {},
) {
  if (allianceFull(name)) return allianceColor(members.map((m) => ({ name: m, seats: 1 })));
  if (opts.isPlayer && opts.playerColor) return opts.playerColor;
  if (opts.isPlayer && opts.playerPartyId) return partyColor(opts.playerPartyId);
  const lead = [...members].sort((a, b) => (opts.contested?.[b] ?? 0) - (opts.contested?.[a] ?? 0))[0];
  return partyColor(lead ?? name);
}

/** "Independent – BRS" (older saves) shown as plain "BRS". */
export function plainGroupName(name: string) {
  return name.replace(/^Independent\s*[–-]\s*/, "");
}

/** JSON.parse reviver that applies plainGroupName to every string in a saved game. */
export function plainNamesReviver(_key: string, value: unknown) {
  return typeof value === "string" ? plainGroupName(value) : value;
}

/** How an alliance is written on screen: "NDA" is N.D.A and "INDIA Alliance" is I.N.D.I.A. Stored names never change. */
export function allianceShort(name: string): string {
  const plain = plainGroupName(name);
  const key = plain.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  if (key === "nda" || key === "national democratic alliance") return "N.D.A";
  if (["india", "india alliance", "indian national developmental inclusive alliance", "indian national development inclusive alliance"].includes(key)) return "I.N.D.I.A";
  return plain;
}
/** The full form shown under the short name of the two national alliances, or "" for any other group. */
export function allianceFull(name: string): string {
  const short = allianceShort(name);
  return short === "N.D.A" ? "National Democratic Alliance" : short === "I.N.D.I.A" ? "Indian National Developmental Inclusive Alliance" : "";
}
/** Writes N.D.A / I.N.D.I.A inside a sentence (notices, offers, summaries). */
export function allianceText(text: string): string {
  return text.replace(/\bINDIA Alliance\b/g, "I.N.D.I.A").replace(/\bNDA\b/g, "N.D.A");
}
