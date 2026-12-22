import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  // Safe React-element inline renderer for **bold**, *italic*, and `code`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1f1f1f]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-[#f0f4f9] border border-[#e0e3e7] text-[12px] font-mono text-[#07327c]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#3c4043]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`${keyPrefix}-ul`} className="list-disc pl-5 space-y-1.5 my-2 text-[#1f1f1f]">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (/^[-*•]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-*•]\s+/, ''));
    } else if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      flushList(`hr${idx}`);
      blocks.push(<hr key={`hr${idx}`} className="border-[#e0e3e7] my-3" />);
    } else if (/^#{1,4}\s+/.test(trimmed)) {
      flushList(`h${idx}`);
      const level = trimmed.match(/^(#{1,4})\s+/)?.[1].length ?? 3;
      const text = trimmed.replace(/^#{1,4}\s+/, '');
      blocks.push(
        <h4
          key={`h${idx}`}
          className={`${level <= 2 ? 'text-base' : 'text-sm'} font-semibold text-[#07327c] pt-1.5`}
        >
          {renderInline(text)}
        </h4>
      );
    } else {
      flushList(`b${idx}`);
      if (!trimmed) {
        blocks.push(<div key={`sp${idx}`} className="h-2" />);
      } else {
        blocks.push(
          <p key={`p${idx}`} className="text-[#1f1f1f]">
            {renderInline(line)}
          </p>
        );
      }
    }
  });
  flushList('end');

  return <div className="space-y-1">{blocks}</div>;
}
