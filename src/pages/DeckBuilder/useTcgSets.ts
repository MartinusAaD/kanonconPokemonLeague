import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TCGDEX_BASE } from "../../utils/tcgdexUtils";
import type { SetsLegality, TcgSet } from "../../types";

/**
 * All card sets from TCGdex, sorted newest first, plus their official
 * abbreviations ("SSP", "PFL", ...), which TCGdex only gives per set. Both
 * are cached in localStorage so repeat visits are fast.
 */

/** TCGdex set ID → release date (yyyy-mm-dd), null when unknown */
type ReleaseDates = Record<string, string | null>;

const SET_CODES_CACHE_KEY = "deckbuilder_set_codes_v1";
const SET_RELEASE_DATES_CACHE_KEY = "deckbuilder_set_dates_v1";
const DATES_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const loadDateCache = (): ReleaseDates => {
  try {
    const { fetchedAt, dates } = JSON.parse(localStorage.getItem(SET_RELEASE_DATES_CACHE_KEY) || "{}");
    return (fetchedAt && Date.now() - fetchedAt < DATES_TTL_MS) ? (dates || {}) : {};
  } catch { return {}; }
};

const saveDateCache = (dates: ReleaseDates) => {
  try {
    localStorage.setItem(SET_RELEASE_DATES_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), dates }));
  } catch {
    // Storage full or blocked (private mode): the dates are just fetched again next time
  }
};

export const compareByReleaseDate = (a: TcgSet, b: TcgSet) => {
  const da = Date.parse(a.releaseDate || "");
  const db = Date.parse(b.releaseDate || "");
  if (!isNaN(da) && !isNaN(db)) return db - da;
  if (!isNaN(db)) return 1;
  if (!isNaN(da)) return -1;
  return a.name.localeCompare(b.name);
};

// Runs Promise.allSettled in chunks to avoid flooding the browser connection pool
const batchedSettle = async <T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  concurrency = 10,
) => {
  const results: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const chunk = items.slice(i, i + concurrency);
    const chunkResults = await Promise.allSettled(chunk.map(fn));
    results.push(...chunkResults);
  }
  return results;
};

export const useTcgSets = () => {
  const [setsLegality, setSetsLegality] = useState<SetsLegality>({});
  const setsLegalityRef = useRef<SetsLegality>({});
  const [sets, setSets] = useState<TcgSet[]>([]);
  const [releaseDates, setReleaseDates] = useState<ReleaseDates>({});
  const [setsLoading, setSetsLoading] = useState(true);
  const setMetaFetchRef = useRef<Partial<Record<string, Promise<SetsLegality[string]>>>>({});

  const sortedSets = useMemo(
    () => [...sets].sort((a, b) => {
      const da = Date.parse(releaseDates[a.id] || "");
      const db = Date.parse(releaseDates[b.id] || "");
      if (!isNaN(da) && !isNaN(db)) return db - da;
      if (!isNaN(db)) return 1;
      if (!isNaN(da)) return -1;
      return a.name.localeCompare(b.name);
    }),
    [sets, releaseDates]
  );

  /** Fetch one set's official abbreviation (once; repeated calls share the request) */
  const ensureSetOfficialCode = useCallback((setId: string) => {
    if (setsLegalityRef.current[setId]) return Promise.resolve(setsLegalityRef.current[setId]);
    if (setMetaFetchRef.current[setId]) return setMetaFetchRef.current[setId];

    const req = fetch(`${TCGDEX_BASE}/sets/${setId}`)
      .then((r) => r.json())
      .then((data: TcgSet) => {
        const info = { officialCode: data.abbreviation?.official || null };
        setSetsLegality((prev) => (prev[setId] ? prev : { ...prev, [setId]: info }));
        return info;
      })
      .catch(() => {
        const info = { officialCode: null };
        setSetsLegality((prev) => (prev[setId] ? prev : { ...prev, [setId]: info }));
        return info;
      })
      .finally(() => {
        delete setMetaFetchRef.current[setId];
      });

    setMetaFetchRef.current[setId] = req;
    return req;
  }, []);

  /** Fetch the abbreviations of several sets in one go */
  const loadSetCodes = useCallback((setIds: string[]) => {
    Promise.all(
      setIds.map((id) =>
        fetch(`${TCGDEX_BASE}/sets/${id}`)
          .then((r) => r.json())
          .then((data: TcgSet): [string, SetsLegality[string]] => [id, { officialCode: data.abbreviation?.official || null }])
          .catch((): [string, SetsLegality[string]] => [id, { officialCode: null }])
      )
    ).then((entries) => {
      setSetsLegality((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
  }, []);

  // Load all sets, then release dates in the background
  useEffect(() => {
    fetch(`${TCGDEX_BASE}/sets`)
      .then((r) => r.json())
      .then(async (data: unknown) => {
        if (!Array.isArray(data)) { setSetsLoading(false); return; }

        const physical = (data as TcgSet[]).filter((s) => !/^[A-Z]/.test(s.id));
        const cached = loadDateCache();

        // sets is set ONCE and never changed — sortedSets derives display order separately
        setSets(physical);
        if (Object.keys(cached).length > 0) setReleaseDates(cached);
        setSetsLoading(false);

        // Background: fetch release dates for any sets not yet cached
        const missing = physical.filter((s) => !cached[s.id]);
        if (missing.length === 0) return;

        const results = await batchedSettle(missing, (s) =>
          fetch(`${TCGDEX_BASE}/sets/${s.id}`)
            .then((r) => r.json())
            .then((d: TcgSet) => ({ id: s.id, releaseDate: d.releaseDate || null }))
            .catch(() => ({ id: s.id, releaseDate: null }))
        );

        const newDates = { ...cached };
        for (const r of results) {
          if (r.status === "fulfilled" && r.value) newDates[r.value.id] = r.value.releaseDate;
        }
        saveDateCache(newDates);
        setReleaseDates(newDates);
      })
      .catch((e) => { console.error(e); setSetsLoading(false); });
  }, []);

  // Restore cached abbreviations once the sets are known
  useEffect(() => {
    if (sets.length === 0) return;
    try {
      const raw = localStorage.getItem(SET_CODES_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      const validIds = new Set(sets.map((s) => s.id));
      const restored: SetsLegality = {};
      for (const [id, info] of Object.entries(parsed as Record<string, { officialCode?: string } | null>)) {
        if (validIds.has(id) && info && typeof info === "object") {
          restored[id] = { officialCode: info.officialCode || null };
        }
      }
      if (Object.keys(restored).length === 0) return;
      setSetsLegality((prev) => ({ ...restored, ...prev }));
    } catch {
      // Ignore corrupted cache; fresh metadata will be fetched as needed.
    }
  }, [sets]);

  useEffect(() => {
    if (Object.keys(setsLegality).length === 0) return;
    try {
      localStorage.setItem(SET_CODES_CACHE_KEY, JSON.stringify(setsLegality));
    } catch {
      // Ignore storage failures (private mode/quota).
    }
  }, [setsLegality]);

  // Background-fetch official abbreviations for the newest sets so the dropdown can match by shorthand.
  useEffect(() => {
    if (sets.length === 0) return;
    const uncached = [...sets]
      .sort(compareByReleaseDate)
      .filter((s) => !(s.id in setsLegalityRef.current));
    if (uncached.length === 0) return;
    const seed = uncached.slice(0, 60);
    (async () => {
      await batchedSettle(seed, (s) => ensureSetOfficialCode(s.id), 6);
    })();
  }, [ensureSetOfficialCode, sets]);

  // Keep setsLegalityRef in sync with state
  useEffect(() => {
    setsLegalityRef.current = setsLegality;
  }, [setsLegality]);

  return {
    sets,
    sortedSets,
    setsLoading,
    setsLegality,
    setsLegalityRef,
    ensureSetOfficialCode,
    loadSetCodes,
  };
};

export type TcgSetsState = ReturnType<typeof useTcgSets>;
