import type { DeckCard } from "../../types";

/** The deck split into Pokémon / Trainer / Energy, each sorted by name */
export const groupDeckSections = (deck: DeckCard[]) =>
  [
    { key: "Pokemon", label: "Pokémon" },
    { key: "Trainer", label: "Trainer" },
    { key: "Energy", label: "Energy" },
  ].map((section) => {
    const cards = deck
      .filter((c) => c.category === section.key)
      .sort((a, b) => a.name.localeCompare(b.name));
    return { ...section, cards, total: cards.reduce((s, c) => s + c.count, 0) };
  });

/** Copies of a card across all its prints (the 4-copy rule counts by name) */
export const countCopiesByName = (deck: DeckCard[], name: string) =>
  deck.reduce((s, c) => s + (c.name.toLowerCase() === name.toLowerCase() ? c.count : 0), 0);
