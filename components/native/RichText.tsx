// Renders an approved copy body string, turning its markdown-style
// [label](href) links into real anchors (the copy freeze uses them for
// the sources and cross-links the pages promise) and **bold** lead-in
// labels into <strong>. RichParagraphs splits a body on its blank lines
// into short paragraphs, so a long step can read as a scannable
// structure (drill → why → self-check) without losing any of its copy.
import type { ReactNode } from "react";

const TOKEN = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;

export function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((match = TOKEN.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      parts.push(<strong key={`b${match.index}`}>{match[1]}</strong>);
    } else {
      parts.push(
        <a key={`a${match.index}`} href={match[3]}>
          {match[2]}
        </a>,
      );
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function RichParagraphs({ text }: { text: string }) {
  const paragraphs = text.split(/\n\n+/);
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i}>
          <RichText text={p} />
        </p>
      ))}
    </>
  );
}
