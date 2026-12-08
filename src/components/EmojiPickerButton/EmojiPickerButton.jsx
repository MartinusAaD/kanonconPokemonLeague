import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./EmojiPickerButton.module.css";

// The picker (and its emoji data) is only downloaded the first time the
// button is clicked, so it does not slow down the rest of the site.
const EmojiPicker = lazy(() => import("emoji-picker-react"));

// Search in both Norwegian and English: take the Norwegian dataset (so
// labels and category names stay Norwegian) and add each emoji's English
// names to its Norwegian ones. Search matches against all names.
const loadEmojiData = async () => {
  const [{ default: nb }, { default: en }] = await Promise.all([
    import("emoji-picker-react/data/emojis-nb"),
    import("emoji-picker-react/data/emojis-en"),
  ]);

  const englishNames = new Map();
  Object.values(en.emojis).forEach((list) =>
    list.forEach((emoji) => englishNames.set(emoji.u, emoji.n)),
  );

  const emojis = Object.fromEntries(
    Object.entries(nb.emojis).map(([category, list]) => [
      category,
      list.map((emoji) => ({
        ...emoji,
        n: [...new Set([...emoji.n, ...(englishNames.get(emoji.u) || [])])],
      })),
    ]),
  );

  return { ...nb, emojis };
};

const LABELS = {
  searchPlaceholder: "Søk",
  searchLabel: "Søk etter emoji (norsk eller engelsk)",
  searchClear: "Tøm",
  searchResultsNone: "Ingen treff",
  searchResultsOne: "1 treff.",
  searchResultsMany: "%n treff.",
  categoryNavigation: "Kategorier",
  loading: "Laster emojier…",
  loadingError: "Kunne ikke laste emojier.",
  retryLoading: "Prøv igjen",
  skinToneNeutral: "Nøytral hudfarge",
  skinToneLight: "Lys hudfarge",
  skinToneMediumLight: "Middels lys hudfarge",
  skinToneMedium: "Middels hudfarge",
  skinToneMediumDark: "Middels mørk hudfarge",
  skinToneDark: "Mørk hudfarge",
};

const PICKER_HEIGHT = 400;
const PICKER_WIDTH = 350;
const GAP = 4; // between button and popover
const EDGE = 8; // keep this far from the window edges

const currentTheme = () =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

/**
 * Where to put the popover (fixed, in window coordinates): below the button
 * when it fits, otherwise above it, and never past the left/right edges.
 */
const computePosition = (trigger) => {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(PICKER_WIDTH, window.innerWidth - EDGE * 2);
  const left = Math.max(
    EDGE,
    Math.min(rect.left, window.innerWidth - width - EDGE),
  );
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  const openUpward =
    spaceBelow < PICKER_HEIGHT + GAP + EDGE && spaceAbove > spaceBelow;

  return openUpward
    ? { left, width, bottom: window.innerHeight - rect.top + GAP }
    : { left, width, top: rect.bottom + GAP };
};

/** Button that opens a full emoji picker; closes and calls onSelect(emoji) on pick. */
const EmojiPickerButton = ({ onSelect }) => {
  const [position, setPosition] = useState(null); // null = closed
  const open = position !== null;
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const toggle = () =>
    setPosition(open ? null : computePosition(triggerRef.current));

  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    // The popover lives outside the button's DOM tree, so check both
    const handlePointer = (e) => {
      if (
        !triggerRef.current?.contains(e.target) &&
        !popoverRef.current?.contains(e.target)
      ) {
        close();
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") close();
    };
    // Follow the button when the page scrolls or the window resizes
    const reposition = () => {
      if (triggerRef.current) setPosition(computePosition(triggerRef.current));
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Emojier"
        title="Emojier"
      >
        😊
      </button>

      {/* Rendered at the end of <body> so no parent (e.g. the form's blur
          effect) can trap it underneath other parts of the page */}
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className={styles.popover}
            style={position}
            role="dialog"
            aria-label="Velg emoji"
          >
            <Suspense
              fallback={<div className={styles.loading}>Laster emojier…</div>}
            >
              <EmojiPicker
                onEmojiClick={(emojiData) => {
                  setPosition(null);
                  onSelect(emojiData.emoji);
                }}
                emojiData={loadEmojiData}
                labels={LABELS}
                theme={currentTheme()}
                emojiStyle="native"
                previewConfig={{ showPreview: false }}
                width="100%"
                height={PICKER_HEIGHT}
                autoFocusSearch
              />
            </Suspense>
          </div>,
          document.body,
        )}
    </>
  );
};

export default EmojiPickerButton;
