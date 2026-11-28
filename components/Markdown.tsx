import React from 'react';

// Small, dependency-free Markdown renderer. It builds React elements (never raw HTML), so AI output
// cannot inject markup. Supports: headings, bold/italic/inline code, lists, block quotes, code fences,
// simple tables and horizontal rules.

interface MarkdownProps {
  text: string;
  className?: string;
  /** Tighter spacing for chat bubbles. */
  compact?: boolean;
}

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  return text.split(INLINE).filter((p) => p !== '').map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key} className="font-bold text-white">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key} className="bg-slate-900 px-1.5 py-0.5 rounded-md text-pink-300 font-mono text-[0.9em] border border-slate-700">{part.slice(1, -1)}</code>;
    if ((part.startsWith('*') && part.endsWith('*') && part.length > 2) || (part.startsWith('_') && part.endsWith('_') && part.length > 2)) return <em key={key}>{part.slice(1, -1)}</em>;
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

const splitRow = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const isTableSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

const Markdown: React.FC<MarkdownProps> = ({ text, className = '', compact = false }) => {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  const gap = compact ? 'mb-2' : 'mb-3';
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const key = `b${k++}`;

    if (line.trim() === '') { i++; continue; }

    // code fence
    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i++;
      blocks.push(<pre key={key} className={`${gap} bg-slate-900 border border-slate-700 rounded-xl p-3 overflow-x-auto text-sm font-mono text-slate-200`}>{code.join('\n')}</pre>);
      continue;
    }

    // headings (also the legacy "🔹 Title" lines used by the study tools)
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h || line.startsWith('🔹')) {
      const level = h ? h[1].length : 3;
      const content = h ? h[2] : line;
      const cls = level <= 2
        ? `${compact ? 'mt-3 mb-2 text-lg' : 'mt-8 mb-4 text-2xl border-b border-slate-700 pb-2'} font-bold text-indigo-300 font-montserrat`
        : `${compact ? 'mt-2 mb-1 text-base' : 'mt-6 mb-3 text-xl'} font-bold text-indigo-300 font-montserrat`;
      blocks.push(React.createElement(level <= 2 ? 'h2' : 'h3', { key, className: cls }, renderInline(content, key)));
      i++;
      continue;
    }

    // horizontal rule
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key} className="my-4 border-slate-700" />);
      i++;
      continue;
    }

    // table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') rows.push(splitRow(lines[i++]));
      blocks.push(
        <div key={key} className={`${gap} overflow-x-auto`}>
          <table className="min-w-full text-sm border border-slate-700 rounded-lg overflow-hidden">
            <thead className="bg-slate-900/70"><tr>{header.map((c, ci) => <th key={ci} className="px-3 py-2 text-left font-bold text-indigo-200 border-b border-slate-700">{renderInline(c, `${key}h${ci}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r, ri) => <tr key={ri} className="odd:bg-slate-900/30">{r.map((c, ci) => <td key={ci} className="px-3 py-2 border-b border-slate-800">{renderInline(c, `${key}r${ri}c${ci}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    // block quote
    if (line.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(<blockquote key={key} className={`${gap} border-l-4 border-indigo-500 bg-slate-900/30 py-2 px-4 rounded-r-lg`}>{renderInline(q.join(' '), key)}</blockquote>);
      continue;
    }

    // lists
    const ul = /^\s*[-*•]\s+/;
    const ol = /^\s*\d+[.)]\s+/;
    if (ul.test(line) || ol.test(line)) {
      const ordered = ol.test(line);
      const re = ordered ? ol : ul;
      const items: string[] = [];
      while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''));
      const ListTag: any = ordered ? 'ol' : 'ul';
      blocks.push(
        <ListTag key={key} className={`${gap} ml-5 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-indigo-400 space-y-1`}>
          {items.map((it, ii) => <li key={ii}>{renderInline(it, `${key}i${ii}`)}</li>)}
        </ListTag>,
      );
      continue;
    }

    blocks.push(<p key={key} className={`${gap} leading-relaxed`}>{renderInline(line, key)}</p>);
    i++;
  }

  return <div className={className}>{blocks}</div>;
};

export default Markdown;
