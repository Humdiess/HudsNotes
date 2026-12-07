import type { NoteContentDoc, ProseMirrorNode, UnifiedNoteDoc } from '@/types/note';

function renderInline(nodes?: ProseMirrorNode[]): string {
  if (!nodes) return '';
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '  \n';
      if (node.type === 'inlineMath') {
        const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : '';
        return latex ? `$${latex}$` : '';
      }
      if (node.type !== 'text' || !node.text) return '';
      let out = node.text;
      for (const mark of node.marks ?? []) {
        if (mark.type === 'bold') out = `**${out}**`;
        else if (mark.type === 'italic') out = `*${out}*`;
        else if (mark.type === 'strike') out = `~~${out}~~`;
        else if (mark.type === 'code') out = `\`${out}\``;
        else if (mark.type === 'link' && typeof mark.attrs?.href === 'string') {
          out = `[${out}](${mark.attrs.href})`;
        }
      }
      return out;
    })
    .join('');
}

function renderBlocks(nodes?: ProseMirrorNode[], indent = ''): string {
  if (!nodes) return '';
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'heading': {
          const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 2)));
          return `${'#'.repeat(level)} ${renderInline(node.content)}\n\n`;
        }
        case 'paragraph': {
          const text = renderInline(node.content);
          return text ? `${indent}${text}\n\n` : '';
        }
        case 'bulletList':
          return (
            (node.content ?? [])
              .map((item) => {
                const first = renderInline(item.content?.[0]?.content);
                return `${indent}- ${first}`;
              })
              .join('\n') + '\n\n'
          );
        case 'orderedList':
          return (
            (node.content ?? [])
              .map((item, i) => {
                const first = renderInline(item.content?.[0]?.content);
                return `${indent}${i + 1}. ${first}`;
              })
              .join('\n') + '\n\n'
          );
        case 'taskList':
          return (
            (node.content ?? [])
              .map((item) => {
                const checked = item.attrs?.checked ? 'x' : ' ';
                const first = renderInline(item.content?.[0]?.content);
                return `${indent}- [${checked}] ${first}`;
              })
              .join('\n') + '\n\n'
          );
        case 'blockquote':
          return (
            renderBlocks(node.content)
              .trim()
              .split('\n')
              .map((line) => `> ${line}`)
              .join('\n') + '\n\n'
          );
        case 'codeBlock': {
          const lang = String(node.attrs?.language ?? '');
          const code = (node.content ?? []).map((n) => n.text ?? '').join('');
          return `\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
        }
        case 'blockMath': {
          const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex.trim() : '';
          return latex ? `$$\n${latex}\n$$\n\n` : '';
        }
        case 'horizontalRule':
          return '---\n\n';
        case 'image': {
          const src = String(node.attrs?.src ?? '');
          const alt = String(node.attrs?.alt ?? 'Gambar catatan');
          return `![${alt}](${src})\n\n`;
        }
        case 'table': {
          const rows = node.content ?? [];
          const lines: string[] = [];
          rows.forEach((row, rIdx) => {
            const cells = (row.content ?? []).map((cell) =>
              renderInline(cell.content?.[0]?.content).replace(/\|/g, '\\|')
            );
            lines.push(`| ${cells.join(' | ')} |`);
            if (rIdx === 0) {
              lines.push(`| ${cells.map(() => '---').join(' | ')} |`);
            }
          });
          return `${lines.join('\n')}\n\n`;
        }
        default:
          return renderBlocks(node.content, indent);
      }
    })
    .join('');
}

export function noteToMarkdown(title: string, doc: NoteContentDoc): string {
  const parts: string[] = [];
  if (title.trim()) parts.push(`# ${title.trim()}`);

  if (doc.type === 'unified-v1') {
    const unified = doc as UnifiedNoteDoc;
    const baseMd = renderBlocks(unified.baseDoc.content).trim();
    if (baseMd) parts.push(baseMd);

    for (const tb of unified.textBoxes) {
      if (tb.text.trim()) parts.push(tb.text.trim());
    }

    for (const tbl of unified.tables) {
      const lines: string[] = [];
      tbl.rows.forEach((row, rIdx) => {
        lines.push(`| ${row.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
        if (rIdx === 0) {
          lines.push(`| ${row.map(() => '---').join(' | ')} |`);
        }
      });
      parts.push(lines.join('\n'));
    }

    for (const img of unified.images) {
      parts.push(`![${img.alt || 'Gambar catatan'}](${img.src})`);
    }

    if (unified.strokes.length > 0) {
      parts.push(`> [Coretan di halaman: ${unified.strokes.length} elemen gambar]`);
    }
  } else {
    const legacyMd = renderBlocks((doc as ProseMirrorNode).content).trim();
    if (legacyMd) parts.push(legacyMd);
  }

  return `${parts.join('\n\n').trim()}\n`;
}
