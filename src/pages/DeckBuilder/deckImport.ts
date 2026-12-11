import { isBasicEnergy } from "../../utils/deckUtils";
import { STANDARD_REG_MARKS, MAX_COPIES } from "../../config/deckConfig";
import {
  TCGDEX_BASE,
  calcStandardLegal,
  calcExpandedLegal,
  getSetId,
  getSetName,
} from "../../utils/tcgdexUtils";
import type { RefObject } from "react";
import type { DeckCard, SetsLegality, TcgCard, TcgSet } from "../../types";

/**
 * Turn a pasted deck list ("4 Charizard ex sv3 54" per line) into deck
 * cards, looking every card up in TCGdex. Cards that can't be found are
 * still added (without image) and listed in `errors`.
 */

export type ImportResult =
  | { ok: true; deck: DeckCard[]; errors: string[]; warnings: string[] }
  | { ok: false; errors: string[] };

interface ImportContext {
  sets: TcgSet[];
  setsLegalityRef: RefObject<SetsLegality>;
  ensureSetOfficialCode: (setId: string) => Promise<SetsLegality[string] | undefined>;
}

interface ParsedLine {
  count: number;
  name: string;
  setId: string;
  number: string;
  category: string;
}

const normalizeSetToken = (token: string | null | undefined) => String(token || "").trim().toLowerCase();

const parseLines = (text: string) => {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  let currentCategory = "Pokemon";
  const parsed: ParsedLine[] = [];
  for (const line of lines) {
    if (/^pok[eé]mon/i.test(line)) { currentCategory = "Pokemon"; continue; }
    if (/^trainer/i.test(line)) { currentCategory = "Trainer"; continue; }
    if (/^energy/i.test(line)) { currentCategory = "Energy"; continue; }
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const count = parseInt(parts[0], 10);
    if (isNaN(count) || count <= 0) continue;
    const number = parts[parts.length - 1];
    const setId = parts[parts.length - 2];
    const name = parts.slice(1, parts.length - 2).join(" ");
    parsed.push({ count, name, setId, number, category: currentCategory });
  }
  return parsed;
};

export const importDeckList = async (
  text: string,
  { sets, setsLegalityRef, ensureSetOfficialCode }: ImportContext,
): Promise<ImportResult> => {
  const parsed = parseLines(text);
  if (parsed.length === 0) {
    return { ok: false, errors: ["Ingen gyldige linjer funnet. Forventet format: «4 Charizard ex sv3 54»"] };
  }

  // ── Map set tokens (IDs and official codes) to TCGdex set IDs ──
  const setTokenToId: Record<string, string> = {};
  for (const s of sets) {
    setTokenToId[normalizeSetToken(s.id)] = s.id;
    if (s.abbreviation?.official) {
      setTokenToId[normalizeSetToken(s.abbreviation.official)] = s.id;
    }
  }
  for (const [id, info] of Object.entries(setsLegalityRef.current)) {
    if (info?.officialCode) setTokenToId[normalizeSetToken(info.officialCode)] = id;
  }

  const resolveImportedSetToken = async (token: string) => {
    const normalized = normalizeSetToken(token);
    if (!normalized) return null;
    if (setTokenToId[normalized]) return setTokenToId[normalized];

    const uncached = sets.filter((s) => !(s.id in setsLegalityRef.current));
    for (let i = 0; i < uncached.length; i += 30) {
      await Promise.allSettled(
        uncached.slice(i, i + 30).map((s) => ensureSetOfficialCode(s.id))
      );
      for (const [id, info] of Object.entries(setsLegalityRef.current)) {
        if (info?.officialCode) setTokenToId[normalizeSetToken(info.officialCode)] = id;
      }
      if (setTokenToId[normalized]) return setTokenToId[normalized];
    }
    return null;
  };

  const uniqueSetTokens = [...new Set(parsed.map((p) => p.setId))];
  const resolvedImportSets: Record<string, string | null> = {};
  for (const setToken of uniqueSetTokens) {
    resolvedImportSets[setToken] = await resolveImportedSetToken(setToken);
  }

  // ── Look up each unique card name (within its set when known) ──
  const uniqueQueries = [
    ...new Set(parsed.map((p) => `${p.name}__${resolvedImportSets[p.setId] || ""}`)),
  ];
  const cache: Record<string, TcgCard[]> = {};
  for (const queryKey of uniqueQueries) {
    const [name, resolvedSetId = ""] = queryKey.split("__");
    try {
      let allCards: TcgCard[] = [];
      if (resolvedSetId) {
        const mainData = await fetch(
          `${TCGDEX_BASE}/cards?${new URLSearchParams({ name, "set.id": resolvedSetId })}`
        ).then((r) => r.json());
        allCards = Array.isArray(mainData) ? mainData : [];
      } else {
        const [mainRes, ...regMarkRes] = await Promise.all([
          fetch(`${TCGDEX_BASE}/cards?${new URLSearchParams({ name })}`),
          ...[...STANDARD_REG_MARKS].map((mark) =>
            fetch(`${TCGDEX_BASE}/cards?${new URLSearchParams({ name, regulationMark: mark })}`)
          ),
        ]);
        const [mainData, ...regMarkData] = await Promise.all([
          mainRes.json(),
          ...regMarkRes.map((r) => r.json()),
        ]);
        allCards = [
          ...(Array.isArray(mainData) ? mainData : []),
          ...regMarkData.flatMap((d) => (Array.isArray(d) ? d : [])),
        ];
      }
      const seen = new Set<string>();
      cache[queryKey] = allCards.filter((c) => {
        if (seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      });
    } catch {
      cache[queryKey] = [];
    }
  }

  // ── Build the deck ──
  const errors: string[] = [];
  const warnings: string[] = [];
  const newDeck: DeckCard[] = [];

  for (const p of parsed) {
    const resolvedSetId = resolvedImportSets[p.setId] || null;
    const queryKey = `${p.name}__${resolvedSetId || ""}`;
    const candidates = cache[queryKey] || [];
    const cardSetId = (c: TcgCard) => getSetId(c.set) || (c.id ? c.id.slice(0, c.id.lastIndexOf("-")) : "");
    const exactSetCandidates = resolvedSetId
      ? candidates.filter((c) => cardSetId(c) === resolvedSetId)
      : candidates;

    const found =
      exactSetCandidates.find((c) => String(c.localId) === String(p.number)) ||
      exactSetCandidates.find((c) => c.name === p.name) ||
      candidates.find((c) => String(c.localId) === String(p.number)) ||
      candidates.find((c) => c.name === p.name);

    if (found) {
      const basic = isBasicEnergy(found.name);
      let cardStage: string | null = null;
      let cardLegal: TcgCard["legal"] | null = null;
      let cardRegMark: string | null = null;
      let cardImage = found.image || null;
      let cardCategory = found.category || null;
      try {
        const full: TcgCard = await fetch(`${TCGDEX_BASE}/cards/${found.id}`).then((r) => r.json());
        cardStage = full.stage || null;
        cardLegal = full.legal || null;
        cardRegMark = full.regulationMark || null;
        cardImage = full.image || cardImage;
        cardCategory = full.category || cardCategory;
      } catch { /* leave nulls, fall back to stub data */ }
      const existing = newDeck.find((c) => c.tcgdexId === found.id);
      if (existing) {
        existing.count += p.count;
      } else {
        newDeck.push({
          tcgdexId: found.id,
          name: found.name,
          // Keep the original abbreviation so exports round-trip correctly.
          setId: p.setId,
          setName: getSetName(found.set),
          number: p.number,
          category: cardCategory || p.category,
          stage: cardStage,
          isBasicEnergy: basic,
          isStandardLegal: calcStandardLegal({ name: found.name, legal: cardLegal, regulationMark: cardRegMark }),
          isExpandedLegal: calcExpandedLegal({ name: found.name, legal: cardLegal, regulationMark: cardRegMark }),
          imageUrl: cardImage ? `${cardImage}/high.webp` : null,
          count: p.count,
        });
      }
    } else {
      errors.push(`Fant ikke: ${p.name} ${p.setId} ${p.number}`);
      newDeck.push({
        tcgdexId: `${p.setId}-${p.number}`,
        name: p.name,
        setId: p.setId,
        setName: "",
        number: p.number,
        category: p.category,
        isBasicEnergy: isBasicEnergy(p.name),
        isStandardLegal: true,
        imageUrl: null,
        count: p.count,
      });
    }
  }

  // ── Warn about more than 4 copies of a card ──
  const nameTotals: Record<string, number> = {};
  for (const card of newDeck) {
    const key = card.name.toLowerCase();
    nameTotals[key] = (nameTotals[key] || 0) + card.count;
  }
  const warnedOverLimit = new Set<string>();
  for (const card of newDeck) {
    const key = card.name.toLowerCase();
    if (!card.isBasicEnergy && !warnedOverLimit.has(key) && nameTotals[key] > MAX_COPIES) {
      warnings.push(`"${card.name}": ${nameTotals[key]} kopier i decket (maks ${MAX_COPIES} tillatt).`);
      warnedOverLimit.add(key);
    }
  }

  return { ok: true, deck: newDeck, errors, warnings };
};
