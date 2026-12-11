import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner } from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckBuilder.module.css";
import { compareByReleaseDate } from "../useTcgSets";
import type { TcgSetsState } from "../useTcgSets";

interface SetPickerProps {
  tcg: TcgSetsState;
  selectedSet: string;
  /** "" = all sets */
  onSelectSet: (setId: string) => void;
}

/** Searchable set dropdown: matches set name, TCGdex ID and official code */
const SetPicker = ({ tcg, selectedSet, onSelectSet }: SetPickerProps) => {
  const { sets, sortedSets, setsLoading, setsLegality, setsLegalityRef, ensureSetOfficialCode } = tcg;
  const [setSearch, setSetSearch] = useState("");
  const [showSetDropdown, setShowSetDropdown] = useState(false);
  const setDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (setDropdownRef.current && !setDropdownRef.current.contains(e.target as Node)) {
        setShowSetDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // On-demand abbreviation fetch when typing in the set dropdown
  useEffect(() => {
    const query = setSearch.trim().toLowerCase();
    if (sets.length === 0 || query.length < 2) return;

    const hasMatch = sets.some((s) => {
      const code = (setsLegalityRef.current[s.id]?.officialCode || "").toLowerCase();
      return (
        s.name.toLowerCase().includes(query)
        || s.id.toLowerCase().includes(query)
        || code.includes(query)
      );
    });
    if (hasMatch) return;

    const uncached = [...sets]
      .sort(compareByReleaseDate)
      .filter((s) => !(s.id in setsLegalityRef.current));
    if (uncached.length === 0) return;

    let cancelled = false;
    const isCodeLikeQuery = !query.includes(" ") && /^[a-z0-9]{2,5}$/.test(query);
    const CHUNK = isCodeLikeQuery ? 40 : 12;
    (async () => {
      for (let i = 0; i < uncached.length && !cancelled; i += CHUNK) {
        await Promise.allSettled(uncached.slice(i, i + CHUNK).map((s) => ensureSetOfficialCode(s.id)));
        if (cancelled) return;
        const found = sets.some((s) =>
          (setsLegalityRef.current[s.id]?.officialCode || "").toLowerCase().includes(query)
        );
        if (found) return;
      }
    })();

    return () => { cancelled = true; };
  }, [ensureSetOfficialCode, setSearch, sets, setsLegalityRef]);

  const pick = (setId: string, label: string) => {
    onSelectSet(setId);
    setSetSearch(label);
    setShowSetDropdown(false);
  };

  return (
    <div className={styles.setDropdownWrapper} ref={setDropdownRef}>
      <div className={styles.setSearchInputWrapper}>
        <input
          className={styles.setSearchInput}
          type="text"
          placeholder={setsLoading ? "Laster sett…" : "Filtrer sett…"}
          disabled={setsLoading}
          value={setSearch}
          onFocus={() => !setsLoading && setShowSetDropdown(true)}
          onChange={(e) => {
            setSetSearch(e.target.value);
            setShowSetDropdown(true);
            if (!e.target.value) onSelectSet("");
          }}
        />
        {setsLoading && (
          <FontAwesomeIcon icon={faSpinner} spin className={styles.setLoadingIcon} />
        )}
        {selectedSet && !setsLoading && (
          <button
            className={styles.setClearBtn}
            onClick={() => {
              onSelectSet("");
              setSetSearch("");
            }}
            title="Fjern sett-filter"
          >
            ×
          </button>
        )}
      </div>
      {showSetDropdown && !setsLoading && (
        <ul className={styles.setDropdownList}>
          <li
            className={`${styles.setDropdownItem} ${!selectedSet ? styles.setDropdownItemSelected : ""}`}
            onMouseDown={() => pick("", "")}
          >
            Alle sett
          </li>
          {sortedSets
            .filter(
              (s) =>
                !setSearch.trim() ||
                s.name.toLowerCase().includes(setSearch.toLowerCase()) ||
                s.id.toLowerCase().includes(setSearch.toLowerCase()) ||
                (s.abbreviation?.official || setsLegality[s.id]?.officialCode || "").toLowerCase().includes(setSearch.toLowerCase())
            )
            .map((s) => (
              <li
                key={s.id}
                className={`${styles.setDropdownItem} ${selectedSet === s.id ? styles.setDropdownItemSelected : ""}`}
                onMouseDown={() => pick(s.id, s.name)}
              >
                {s.name}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
};

export default SetPicker;
