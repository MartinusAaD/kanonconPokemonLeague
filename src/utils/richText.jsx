/**
 * Event descriptions are stored as TipTap JSON:
 *   { type: "doc", content: [{ type: "paragraph", content: [
 *       { type: "text", text: "Hei", marks: [{ type: "bold" }] }, ...] }] }
 * Older descriptions are plain strings. Both are turned into React elements
 * here (never raw HTML), so nothing in a description can inject code.
 */

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

/** Editor content for a stored description (TipTap JSON or plain string). */
export const toEditorDoc = (value) => {
  if (value && typeof value === "object") return value;
  if (!value) return EMPTY_DOC;
  // Plain text: one paragraph per line
  return {
    type: "doc",
    content: value.split("\n").map((line) =>
      line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" },
    ),
  };
};

/** Plain text of a stored description (for "is it empty?" checks). */
export const richTextToPlain = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  const walk = (node) =>
    node.type === "text"
      ? node.text || ""
      : node.type === "hardBreak"
        ? "\n"
        : (node.content || []).map(walk).join(node.type === "doc" ? "\n" : "");
  return walk(value);
};

const MARK_TAGS = { bold: "strong", italic: "em", underline: "u" };

const renderText = (node, key) => {
  // Wrap the text in one element per mark: bold+italic -> <strong><em>
  return (node.marks || []).reduceRight((child, mark, i) => {
    const Tag = MARK_TAGS[mark.type];
    return Tag ? <Tag key={`${key}-${i}`}>{child}</Tag> : child;
  }, node.text || "");
};

const renderNode = (node, key) => {
  switch (node.type) {
    case "text":
      return <span key={key}>{renderText(node, key)}</span>;
    case "hardBreak":
      return <br key={key} />;
    case "paragraph":
      return (
        <p key={key}>
          {node.content?.length ? node.content.map((c, i) => renderNode(c, `${key}-${i}`)) : <br />}
        </p>
      );
    default:
      // Unknown node types: show their contents, drop the wrapper
      return <span key={key}>{(node.content || []).map((c, i) => renderNode(c, `${key}-${i}`))}</span>;
  }
};

/** React elements for a stored description. */
export const renderRichText = (value) =>
  (toEditorDoc(value).content || []).map((node, i) => renderNode(node, `n${i}`));
