import { useLayoutEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import styles from "./EventDescription.module.css";
import { renderRichText, richTextToPlain } from "../../utils/richText";
import type { RichTextValue } from "../../types";

/**
 * Event description, collapsed to a few lines with a "Vis mer" button.
 * The button only appears when the text is actually longer than the preview.
 * `text` is TipTap JSON (formatted) or a plain string (older events).
 */
const EventDescription = ({ text }: { text: RichTextValue }) => {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;

    const measure = () => {
      // Only measure while collapsed; once expanded the button must stay
      if (!el.classList.contains(styles.collapsed)) return;
      setOverflows(el.scrollHeight > el.clientHeight + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  if (!richTextToPlain(text).trim()) return null;

  return (
    <section className={styles.container}>
      <div
        ref={textRef}
        id="event-description-text"
        className={`${styles.text} ${expanded ? "" : styles.collapsed} ${
          !expanded && overflows ? styles.faded : ""
        }`}
      >
        {renderRichText(text)}
      </div>
      {overflows && (
        <button
          type="button"
          className={styles.toggle}
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="event-description-text"
        >
          {expanded ? "Vis mindre" : "Vis mer"}
          <FontAwesomeIcon
            icon={faChevronDown}
            className={`${styles.chevron} ${expanded ? styles.chevronUp : ""}`}
          />
        </button>
      )}
    </section>
  );
};

export default EventDescription;
