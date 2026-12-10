import { useId, useRef } from "react";
import { X } from "lucide-react";
import changelog from "../CHANGELOG.md?raw";

function inlineMarkdown(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (index % 2 === 0) return part;
    return part.startsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <code key={index}>{part.slice(1, -1)}</code>;
  });
}

// The bundled changelog uses headings, paragraphs and unordered lists.
function ChangelogContent() {
  return changelog.trim().split(/\r?\n\s*\r?\n/).map((block, index) => {
    if (block.startsWith("# ")) return null;
    if (block.startsWith("## ")) return <h3 key={index}>{inlineMarkdown(block.slice(3))}</h3>;
    if (block.startsWith("### ")) return <h4 key={index}>{inlineMarkdown(block.slice(4))}</h4>;
    if (block.startsWith("- ")) {
      return <ul key={index}>{block.slice(2).split(/\r?\n- /).map((item, itemIndex) =>
        <li key={itemIndex}>{inlineMarkdown(item)}</li>
      )}</ul>;
    }
    return <p key={index}>{inlineMarkdown(block)}</p>;
  });
}

export function Changelog() {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const open = () => {
    dialog.current?.showModal();
    if (content.current) {
      content.current.scrollTop = 0;
      content.current.focus();
    }
  };
  const close = () => dialog.current?.close();

  return <>
    <button ref={trigger} type="button" className="secondary changelog-trigger" onClick={open}>
      Visa ändringslogg
    </button>
    <dialog ref={dialog} className="link-list-dialog changelog-dialog" aria-labelledby={titleId}
      onClose={() => trigger.current?.focus()}>
      <header>
        <h2 id={titleId}>Ändringslogg</h2>
        <button type="button" aria-label="Stäng ändringsloggen" onClick={close}><X /></button>
      </header>
      <div ref={content} className="changelog-content" tabIndex={0} role="region" aria-label="Versionshistorik">
        <ChangelogContent />
      </div>
      <button type="button" className="secondary link-list-close" onClick={close}>Stäng</button>
    </dialog>
  </>;
}
