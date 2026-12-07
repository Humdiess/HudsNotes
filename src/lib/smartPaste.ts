import { preprocessMathPastedHTML, splitTextWithMath } from '@/components/editor/MathExtension';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/'/g, '&#39;');
}

/**
 * Checks whether clipboard HTML already carries genuine rich-text semantic markup
 * (headings, lists, tables, bold/italic, math widgets, blockquotes).
 */
export function htmlHasRichSemantics(html: string): boolean {
  if (!html || !html.trim()) return false;
  return /<(?:h[1-6]|table|thead|tbody|tr|th|td|ul|ol|li|strong|b|em|i|u|s|del|mark|blockquote|pre|code|hr|img|math)\b|katex|mjx-|math-inline|math-block|data-type="inline-math"|data-type="block-math"|font-weight:\s*(?:bold|[6-9]00)|font-style:\s*italic/i.test(
    html
  );
}

/**
 * Heuristic detector for raw Markdown / LaTeX plain text pasted from
 * ChatGPT "Copy", Gemini "Copy", GitHub, Notion, VS Code, or chat apps.
 */
export function looksLikeRawMarkdown(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Fenced code blocks
  if (/^```[\w-]*\s*$/m.test(trimmed)) return true;
  // Headings (# Title, ## Section, etc.)
  if (/^#{1,6}\s+\S/m.test(trimmed)) return true;
  // GFM Tables (header + separator row)
  if (/^\|.+\|\s*\r?\n\|[\s:|-]+\|/m.test(trimmed)) return true;
  // Task list items
  if (/^\s*[-*+]\s+\[[ xX]\]\s+\S/m.test(trimmed)) return true;
  // Block math $$...$$ or \[...\] or inline \(...\)
  if (/(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$|(?<!\\)\\\[[\s\S]+?(?<!\\)\\\]|(?<!\\)\\\([\s\S]+?(?<!\\)\\\)/.test(trimmed)) {
    return true;
  }
  // Inline LaTeX math $...$
  if (splitTextWithMath(trimmed) !== null) return true;
  // Strong **text**, strikethrough ~~text~~, markdown link [label](url), inline `code`
  if (/\*\*[^*\n]+\*\*|~~[^~\n]+~~|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|`[^`\n]+`/.test(trimmed)) {
    return true;
  }
  // Blockquote
  if (/^>\s+\S/m.test(trimmed)) return true;
  // Multi-line bullet or numbered list
  const listLines = trimmed.match(/^\s*(?:[-*+•]|\d+\.)\s+\S/gm);
  if (listLines && listLines.length >= 2) return true;
  // Horizontal rule with surrounding content
  if (trimmed.includes('\n') && /^\s*(?:---+|\*\*\*+|___+)\s*$/m.test(trimmed)) {
    return true;
  }

  return false;
}

/**
 * Converts inline Markdown (bold, italic, strike, code, links, highlight, math)
 * into clean HTML while protecting inline code and LaTeX math from mangling.
 */
function parseInlineMarkdown(raw: string): string {
  const tokens: string[] = [];
  const stash = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TOK${idx}\u0000`;
  };

  // 1) Protect inline `code` first so `$` or `*` inside code stays literal
  let s = raw.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  // 2) Protect inline & display math delimiters BEFORE bold/italic underscore parsing
  //    so `$J_3 = K_3 = Q_0 \cdot Q_1$` never turns `_3 = K_` into <em>!
  const mathSegs = splitTextWithMath(s);
  if (mathSegs) {
    s = mathSegs
      .map((seg) => {
        if (seg.kind === 'text') return seg.value;
        return stash(
          `<span data-type="inline-math" data-latex="${escapeAttr(seg.value)}"></span>`
        );
      })
      .join('');
  }

  // 3) Escape remaining raw HTML characters safely
  s = escapeHtml(s);

  // 4) Links [label](https://...)
  s = s.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, label: string, url: string) =>
      `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`
  );

  // 5) Bold + Italic ***text***
  s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold **text** and __text__
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\w])__([^_\n]+?)__(?!\w)/g, '$1<strong>$2</strong>');
  // Italic *text* and _text_
  s = s.replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '<em>$1</em>');
  s = s.replace(/(^|[^\w])_([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
  // Strikethrough ~~text~~
  s = s.replace(/~~([^~\n]+?)~~/g, '<s>$1</s>');
  // Highlight ==text==
  s = s.replace(/==([^=\n]+?)==/g, '<mark>$1</mark>');

  // 6) Restore protected code & math tokens
  return s.replace(/\u0000TOK(\d+)\u0000/g, (_m, i: string) => tokens[Number(i)] ?? '');
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  let escaped = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (escaped) {
      cur += ch;
      escaped = false;
    } else if (ch === '\\') {
      if (trimmed[i + 1] === '|') {
        escaped = true;
      } else {
        cur += ch;
      }
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('-')) return false;
  return /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t);
}

/**
 * Converts full Markdown (GFM + KaTeX math) into clean semantic HTML
 * ready for Tiptap insertion.
 */
export function markdownToCleanHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```
    const fenceMatch = /^```([\w+-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? '';
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const langAttr = lang ? ` class="language-${escapeAttr(lang)}"` : '';
      out.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Standalone multi-line or single-line display math $$...$$ or \[...\]
    if (/^\$\$/.test(trimmed) || /^\\\[/.test(trimmed)) {
      const isDollar = trimmed.startsWith('$$');
      const closeRe = isDollar ? /\$\$\s*$/ : /\\\]\s*$/;
      const openLen = 2;
      if (trimmed.length > 4 && closeRe.test(trimmed)) {
        const inner = trimmed.slice(openLen).replace(closeRe, '').trim();
        out.push(`<div data-type="block-math" data-latex="${escapeAttr(inner)}"></div>`);
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(openLen).trim();
      if (firstRest) mathLines.push(firstRest);
      let j = i + 1;
      let closed = false;
      while (j < lines.length) {
        const curTrim = lines[j].trim();
        if (closeRe.test(curTrim)) {
          const beforeClose = curTrim.replace(closeRe, '').trim();
          if (beforeClose) mathLines.push(beforeClose);
          closed = true;
          j++;
          break;
        }
        mathLines.push(lines[j]);
        j++;
      }
      if (closed) {
        out.push(
          `<div data-type="block-math" data-latex="${escapeAttr(mathLines.join('\n').trim())}"></div>`
        );
        i = j;
        continue;
      }
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Heading (# .. ###### -> h1..h3)
    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(3, headingMatch[1].length);
      out.push(`<h${level}>${parseInlineMarkdown(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes('|')) break;
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const colCount = Math.max(
        headers.length,
        ...bodyRows.map((r) => r.length)
      );
      const theadCells = Array.from({ length: colCount }, (_, idx) => {
        const cell = headers[idx] ?? '';
        return `<th><p>${parseInlineMarkdown(cell)}</p></th>`;
      }).join('');
      const tbodyHtml = bodyRows
        .map((row) => {
          const cells = Array.from({ length: colCount }, (_, idx) => {
            const cell = row[idx] ?? '';
            return `<td><p>${parseInlineMarkdown(cell)}</p></td>`;
          }).join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      out.push(
        `<table><thead><tr>${theadCells}</tr></thead><tbody>${tbodyHtml}</tbody></table>`
      );
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      out.push(
        `<blockquote><p>${quoteLines.map(parseInlineMarkdown).join('<br>')}</p></blockquote>`
      );
      continue;
    }

    // Task List (- [ ] / - [x])
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i]);
        if (m) {
          const checked = m[1].toLowerCase() === 'x';
          items.push(
            `<li data-type="taskItem" data-checked="${checked}"><p>${parseInlineMarkdown(m[2])}</p></li>`
          );
        }
        i++;
      }
      out.push(`<ul data-type="taskList">${items.join('')}</ul>`);
      continue;
    }

    // Unordered Bullet List (-, *, +, •) with 1-level nested sub-bullets
    if (/^\s*[-*+•]\s+/.test(line)) {
      const renderBulletList = (baseIndent: number): string => {
        const liParts: string[] = [];
        while (i < lines.length) {
          const m = /^(\s*)[-*+•]\s+(.*)$/.exec(lines[i]);
          if (!m) break;
          const indent = m[1].length;
          if (indent < baseIndent) break;
          if (indent > baseIndent) {
            if (liParts.length > 0) {
              const nested = renderBulletList(indent);
              liParts[liParts.length - 1] = liParts[liParts.length - 1].replace(
                /<\/li>$/,
                `${nested}</li>`
              );
              continue;
            }
          }
          const content = m[2];
          i++;
          liParts.push(`<li><p>${parseInlineMarkdown(content)}</p></li>`);
        }
        return `<ul>${liParts.join('')}</ul>`;
      };
      const baseIndent = (/^(\s*)/.exec(line)?.[1] ?? '').length;
      out.push(renderBulletList(baseIndent));
      continue;
    }

    // Ordered List (1. 2. ...)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = /^\s*\d+\.\s+(.*)$/.exec(lines[i]);
        if (m) {
          items.push(`<li><p>${parseInlineMarkdown(m[1])}</p></li>`);
        }
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Normal paragraph (group consecutive non-structural lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^```/.test(curTrim) ||
        /^#{1,6}\s+/.test(curTrim) ||
        /^(?:---+|\*\*\*+|___+)$/.test(curTrim) ||
        /^>\s?/.test(curTrim) ||
        /^\s*[-*+•]\s+/.test(cur) ||
        /^\s*\d+\.\s+/.test(cur) ||
        /^\$\$/.test(curTrim) ||
        /^\\\[/.test(curTrim) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curTrim);
      i++;
    }
    if (paraLines.length > 0) {
      out.push(`<p>${paraLines.map(parseInlineMarkdown).join('<br>')}</p>`);
    }
  }

  return out.join('');
}

/**
 * Cleans pasted HTML from Gemini, ChatGPT, Notion, Google Docs, Word, and web pages:
 * - Deduplicates KaTeX / MathJax / MathML into clean HudsNotes math nodes
 * - Removes copy buttons, toolbar icons, dark-mode hardcoded background/text colors
 * - Converts inline font-weight/font-style spans into semantic <strong>/<em>
 * - Preserves headings, lists, tables, code blocks, links, and paragraph alignment
 */
export function cleanUniversalPastedHTML(rawHtml: string): string {
  const mathCleaned = preprocessMathPastedHTML(rawHtml);
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return mathCleaned;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(mathCleaned, 'text/html');

    // 1) Strip non-content AI/web UI chrome (copy buttons, icons, decorative headers)
    doc.body
      .querySelectorAll(
        'script, style, meta, link, noscript, button, mat-icon, svg, .code-block-decoration, .copy-code-button, [class*="copy-button"], [class*="toolbar"], [aria-hidden="true"]:not([data-type="inline-math"]):not([data-type="block-math"]), .sr-only, .visually-hidden'
      )
      .forEach((el) => {
        if (!el.closest('[data-type="inline-math"], [data-type="block-math"]')) {
          el.remove();
        }
      });

    // 2) Clean Gemini code-block language label divs directly above <pre>
    doc.body.querySelectorAll('code-block, .code-block').forEach((block) => {
      const pre = block.querySelector('pre');
      if (pre) {
        block.replaceWith(pre);
      }
    });

    // 3) Normalize inline bold/italic/underline/strike styles (Google Docs / Word / Notion)
    //    and strip ugly hardcoded background/color/font-family/font-size overrides!
    const allElements = Array.from(doc.body.querySelectorAll('*'));
    for (const el of allElements) {
      if (!el.isConnected) continue;
      const tag = el.tagName.toLowerCase();

      // Keep our clean math placeholders intact
      if (
        el.getAttribute('data-type') === 'inline-math' ||
        el.getAttribute('data-type') === 'block-math'
      ) {
        continue;
      }

      const styleAttr = el.getAttribute('style') ?? '';

      // Preserve semantic text alignment on paragraphs & headings
      let preservedAlign = '';
      if (/^(?:p|h[1-6]|div)$/.test(tag) && styleAttr) {
        const alignMatch = /text-align\s*:\s*(left|center|right|justify)/i.exec(styleAttr);
        if (alignMatch) {
          preservedAlign = alignMatch[1].toLowerCase();
        }
      }

      // Convert Google Docs / Word styled <span> into semantic <strong>/<em>/<u>/<s>
      if (tag === 'span' && styleAttr) {
        const isBold =
          /font-weight\s*:\s*(?:bold|[6-9]00)/i.test(styleAttr);
        const isItalic = /font-style\s*:\s*italic/i.test(styleAttr);
        const isUnderline = /text-decoration[^;]*underline/i.test(styleAttr);
        const isStrike = /text-decoration[^;]*line-through/i.test(styleAttr);

        if (isBold || isItalic || isUnderline || isStrike) {
          let innerNode: HTMLElement = doc.createElement('span');
          while (el.firstChild) innerNode.appendChild(el.firstChild);
          if (isStrike) {
            const w = doc.createElement('s');
            w.appendChild(innerNode);
            innerNode = w;
          }
          if (isUnderline) {
            const w = doc.createElement('u');
            w.appendChild(innerNode);
            innerNode = w;
          }
          if (isItalic) {
            const w = doc.createElement('em');
            w.appendChild(innerNode);
            innerNode = w;
          }
          if (isBold) {
            const w = doc.createElement('strong');
            w.appendChild(innerNode);
            innerNode = w;
          }
          el.replaceWith(innerNode);
          continue;
        }
      }

      // Strip attributes that pollute styling in Light/Dark mode
      const allowedAttrs = new Set<string>(['href', 'src', 'alt', 'colspan', 'rowspan', 'data-type', 'data-checked', 'data-latex', 'data-color']);
      for (const attr of Array.from(el.attributes)) {
        if (!allowedAttrs.has(attr.name.toLowerCase())) {
          el.removeAttribute(attr.name);
        }
      }

      if (preservedAlign && preservedAlign !== 'left') {
        el.setAttribute('style', `text-align: ${preservedAlign}`);
      }

      // Map h4/h5/h6 cleanly to h3 (matches Tiptap StarterKit levels [1, 2, 3])
      if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
        const h3 = doc.createElement('h3');
        while (el.firstChild) h3.appendChild(el.firstChild);
        if (preservedAlign && preservedAlign !== 'left') {
          h3.setAttribute('style', `text-align: ${preservedAlign}`);
        }
        el.replaceWith(h3);
      }
    }

    // 4) Unwrap Google Docs <b> wrapper around entire doc (font-weight: normal wrapper bug)
    doc.body.querySelectorAll('b').forEach((b) => {
      if (b.querySelector('p, h1, h2, h3, ul, ol, table')) {
        const frag = doc.createDocumentFragment();
        while (b.firstChild) frag.appendChild(b.firstChild);
        b.replaceWith(frag);
      }
    });

    return doc.body.innerHTML;
  } catch {
    return mathCleaned;
  }
}
