import { useEffect } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { ChainedCommands, Editor } from "@tiptap/core";
import type { RichTextNode, RichTextValue } from "../../types";
import EmojiPickerButton from "../EmojiPickerButton/EmojiPickerButton";
import { toEditorDoc } from "../../utils/richText";
import styles from "./DescriptionEditor.module.css";

// Only what a description needs. Everything else is switched off, so
// pasted headings, lists, links etc. come in as plain text.
const extensions = [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    link: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    strike: false,
  }),
];

type Format = "bold" | "italic" | "underline";

const FORMATS: { name: Format; label: string; shortcut: string; className: string; text: string }[] = [
  { name: "bold", label: "Fet", shortcut: "Ctrl+B", className: "bold", text: "B" },
  { name: "italic", label: "Kursiv", shortcut: "Ctrl+I", className: "italic", text: "I" },
  { name: "underline", label: "Understrek", shortcut: "Ctrl+U", className: "underline", text: "U" },
];

const toggleCommand: Record<Format, (chain: ChainedCommands) => ChainedCommands> = {
  bold: (chain) => chain.toggleBold(),
  italic: (chain) => chain.toggleItalic(),
  underline: (chain) => chain.toggleUnderline(),
};

const EMPTY_STATE = { bold: false, italic: false, underline: false, isEmpty: true, length: 0 };

/**
 * Facebook, Messenger etc. draw emojis as <img alt="🙂">. The editor has no
 * images, so those would be dropped on paste: put the alt text back instead.
 */
const imagesToAltText = (html: string) => {
  if (!html.includes("<img")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("img").forEach((img) => {
    img.replaceWith(doc.createTextNode(img.getAttribute("alt") || ""));
  });
  return doc.body.innerHTML;
};

/** A destroyed editor has no schema; reading from it throws. */
const isUsable = (editor: Editor | null): editor is Editor => Boolean(editor?.schema);

/** Character count, read from the document (paragraph breaks count as 1). */
const textLength = (editor: Editor) => {
  const { doc } = editor.state;
  return doc.textBetween(0, doc.content.size, "\n", "\n").length;
};

/**
 * Description editor: bold/italic/underline show while typing (buttons or
 * Ctrl+B/I/U), plus an emoji picker and a character counter.
 * onChange(value, length): value is TipTap JSON, or "" when empty.
 */
interface DescriptionEditorProps {
  id: string;
  value: RichTextValue;
  onChange: (value: RichTextNode | "", length: number) => void;
  maxLength: number;
  placeholder?: string;
}

const DescriptionEditor = ({ id, value, onChange, maxLength, placeholder }: DescriptionEditorProps) => {
  const editor = useEditor({
    extensions,
    content: toEditorDoc(value),
    editorProps: {
      attributes: { id, class: styles.content, "aria-multiline": "true", role: "textbox" },
      transformPastedHTML: imagesToAltText,
    },
    onUpdate: ({ editor }) => {
      // JSON round-trip drops any `undefined`, which Firestore refuses to save
      const doc = editor.isEmpty ? "" : JSON.parse(JSON.stringify(editor.getJSON()));
      onChange(doc, textLength(editor));
    },
  });

  // Which buttons are active, empty state and length; re-renders only when these change
  const state = useEditorState({
    editor,
    selector: ({ editor }) =>
      // In development React mounts twice, so TipTap destroys the first editor
      // (schema = null). Skip it instead of reading from it.
      !isUsable(editor)
        ? EMPTY_STATE
        : {
            bold: editor.isActive("bold"),
            italic: editor.isActive("italic"),
            underline: editor.isActive("underline"),
            isEmpty: editor.isEmpty,
            length: textLength(editor),
          },
  });

  // Follow outside changes (e.g. the form is reset after saving)
  useEffect(() => {
    if (!isUsable(editor)) return;
    const next = toEditorDoc(value);
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(next)) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!isUsable(editor)) return null;

  const insertEmoji = (emoji: string) => editor.chain().focus().insertContent(emoji).run();
  const overLimit = state.length > maxLength;

  return (
    <div className={styles.editor}>
      <div className={`${styles.box} ${overLimit ? styles.boxError : ""}`}>
        {state.isEmpty && (
          <div className={styles.placeholder} aria-hidden="true">
            {placeholder}
          </div>
        )}
        <EditorContent editor={editor} />
      </div>

      <div className={styles.footer}>
        <div className={styles.tools}>
          {FORMATS.map((f) => (
            <button
              key={f.name}
              type="button"
              className={`${styles.toolButton} ${styles[f.className]} ${
                state[f.name] ? styles.toolButtonActive : ""
              }`}
              // Keep the text selection: don't let the button steal focus
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleCommand[f.name](editor.chain().focus()).run()}
              aria-label={f.label}
              aria-pressed={state[f.name]}
              title={`${f.label} (${f.shortcut})`}
            >
              {f.text}
            </button>
          ))}
          <EmojiPickerButton onSelect={insertEmoji} />
        </div>

        <p className={`${styles.charCount} ${overLimit ? styles.charCountError : ""}`}>
          {state.length}/{maxLength}
        </p>
      </div>
    </div>
  );
};

export default DescriptionEditor;
