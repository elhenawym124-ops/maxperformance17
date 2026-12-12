import React from "react";

/**
 * Minimal renderer for agent replies: Arabic prose with the occasional `**bold**`,
 * `` `code` ``, bullet or numbered line. Enough to keep raw markdown marks off a
 * merchant screen without pulling a markdown parser into the admin bundle.
 */
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;

function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(INLINE)
        .filter(Boolean)
        .map((part, index) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={index} className="font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={index}
                dir="ltr"
                className="rounded bg-muted/70 px-1 py-px font-mono text-[11.5px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={index}>{part}</React.Fragment>;
        })}
    </>
  );
}

export default function AgentChatMessageBody({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-1 list-disc space-y-0.5 ps-4">
        {bullets.map((item, index) => (
          <li key={index}>
            <Inline text={item} />
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  text.split("\n").forEach((line, index) => {
    const trimmed = line.trim();
    const bullet = /^[-•*]\s+(.*)$/.exec(trimmed);
    if (bullet) {
      bullets.push(bullet[1]);
      return;
    }
    flushBullets();
    if (!trimmed) {
      blocks.push(<div key={index} className="h-2" />);
      return;
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push(
        <p key={index} className="mt-1 font-semibold">
          <Inline text={heading[1]} />
        </p>,
      );
      return;
    }
    blocks.push(
      <p key={index} className="whitespace-pre-wrap">
        <Inline text={line} />
      </p>,
    );
  });
  flushBullets();

  return <div className="space-y-0.5">{blocks}</div>;
}
