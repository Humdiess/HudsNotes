'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Fragment, Slice, type Node as PMNode, type Schema } from '@tiptap/pm/model';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import type { ProseMirrorNode } from '@/types/note';
import { CheckIcon, CloseIcon, TrashIcon } from '@/components/icons/Icons';

const QUICK_MATH_SNIPPETS: Array<{ label: string; insert: string; tip: string }> = [
  { label: 'a/b', insert: '\\frac{a}{b}', tip: 'Pecahan' },
  { label: 'xⁿ', insert: 'x^{n}', tip: 'Pangkat' },
  { label: 'xᵢ', insert: 'x_{i}', tip: 'Indeks bawah' },
  { label: '√x', insert: '\\sqrt{x}', tip: 'Akar kuadrat' },
  { label: 'Q̄', insert: '\\overline{Q}', tip: 'Komplemen / bar atas' },
  { label: '·', insert: ' \\cdot ', tip: 'Perkalian titik' },
  { label: '→', insert: ' \\rightarrow ', tip: 'Panah kanan' },
  { label: '≥', insert: ' \\ge ', tip: 'Lebih besar sama dengan' },
  { label: '≤', insert: ' \\le ', tip: 'Lebih kecil sama dengan' },
  { label: '∑', insert: '\\sum_{i=1}^{n} ', tip: 'Sigma penjumlahan' },
];

function renderKatexHtml(
  latex: string,
  displayMode: boolean
): { html: string; empty: boolean } {
  const cleaned = latex.trim();
  if (!cleaned) return { html: '', empty: true };
  try {
    const html = katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'html',
    });
    return { html, empty: false };
  } catch {
    return { html: '', empty: false };
  }
}

/* ==================== RAW MATH TOKENIZER ==================== */

export interface MathSegment {
  kind: 'text' | 'inlineMath' | 'blockMath';
  value: string;
}

/**
 * Splits a plain text string into text and math segments.
 * Supports:
 * - $$...$$ (display/block math)
 * - \[...\] (display/block math)
 * - \(...\) (inline math)
 * - $...$   (inline math, safely ignoring currency like $5 or $10-$20)
 */
export function splitTextWithMath(input: string): MathSegment[] | null {
  if (
    !input.includes('$') &&
    !input.includes('\\(') &&
    !input.includes('\\[')
  ) {
    return null;
  }

  const tokenRegex =
    /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]|(?<!\\)\\\(([\s\S]+?)(?<!\\)\\\)|(?<![\\$])\$([^\s$\n](?:[^$\n]*?[^\s$\n])?)\$(?!\d)/g;

  const segments: MathSegment[] = [];
  let lastIndex = 0;
  let foundMath = false;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    const fullStart = match.index;
    const fullEnd = tokenRegex.lastIndex;

    const blockDollar = match[1];
    const blockBracket = match[2];
    const inlineParen = match[3];
    const inlineDollar = match[4];

    const isBlock = blockDollar !== undefined || blockBracket !== undefined;
    const rawLatex = (blockDollar ?? blockBracket ?? inlineParen ?? inlineDollar ?? '').trim();

    if (!rawLatex) continue;

    // Extra currency safety for inline $...$: reject plain number ranges like "$10 - 20$" or "$50 USD"
    if (inlineDollar !== undefined) {
      if (/^\d+(?:[.,]\d+)?(?:\s+[A-Za-z]{2,})?$/.test(rawLatex)) {
        continue;
      }
    }

    if (fullStart > lastIndex) {
      segments.push({ kind: 'text', value: input.slice(lastIndex, fullStart) });
    }
    segments.push({
      kind: isBlock ? 'blockMath' : 'inlineMath',
      value: rawLatex,
    });
    foundMath = true;
    lastIndex = fullEnd;
  }

  if (!foundMath) return null;

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

/* ==================== HTML PASTE DEDUP (ChatGPT, Gemini, KaTeX, MathJax, Wikipedia) ==================== */

function cleanExtractedLatex(raw: string): string {
  let out = raw.replace(/\u200b/g, '').trim();
  // Strip Wikipedia's {\displaystyle ...} wrapper
  if (out.startsWith('{\\displaystyle') && out.endsWith('}')) {
    out = out.slice('{\\displaystyle'.length, -1).trim();
  }
  if (out.startsWith('\\displaystyle')) {
    out = out.slice('\\displaystyle'.length).trim();
  }
  return out;
}

function extractLatexFromElement(el: Element): string {
  const directAttr =
    el.getAttribute('data-latex') ||
    el.getAttribute('data-math') ||
    el.getAttribute('data-tex') ||
    el.getAttribute('data-formula');
  if (directAttr && directAttr.trim()) {
    return cleanExtractedLatex(directAttr);
  }

  const annotation = el.querySelector(
    'annotation[encoding*="tex" i], annotation[encoding*="latex" i], annotation'
  );
  if (annotation?.textContent?.trim()) {
    return cleanExtractedLatex(annotation.textContent);
  }

  const texScript = el.querySelector('script[type*="math/tex" i]');
  if (texScript?.textContent?.trim()) {
    return cleanExtractedLatex(texScript.textContent);
  }

  const mathEl = el.tagName.toLowerCase() === 'math' ? el : el.querySelector('math');
  const altText = mathEl?.getAttribute('alttext') || el.getAttribute('alttext');
  if (altText && altText.trim()) {
    return cleanExtractedLatex(altText);
  }

  // Fallback: read ONLY one visual representation so MathML + HTML never triple-concat!
  const katexHtml = el.querySelector('.katex-html');
  if (katexHtml?.textContent?.trim()) {
    return cleanExtractedLatex(katexHtml.textContent);
  }

  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll('.katex-mathml, mjx-assistive-mml, annotation, script')
    .forEach((n) => n.remove());
  return cleanExtractedLatex(clone.textContent ?? '');
}

/**
 * Cleans clipboard HTML before ProseMirror parses it.
 * Eliminates ChatGPT / Gemini / KaTeX / MathJax triple-text duplication
 * (e.g. `A\BCA \backslash BCA\BC`, `AAA`, `→\rightarrow→`) and replaces each
 * math widget with a single clean HudsNotes math element.
 */
export function preprocessMathPastedHTML(html: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return html;
  }
  const hasMathMarkup =
    html.includes('katex') ||
    html.includes('mjx-') ||
    html.includes('<math') ||
    html.includes('math-inline') ||
    html.includes('math-block') ||
    html.includes('data-math') ||
    html.includes('data-latex') ||
    html.includes('mwe-math') ||
    html.includes('notion-text-equation');

  if (!hasMathMarkup) return html;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const selectors = [
      '.katex-display',
      '.math-block',
      'div.math-display',
      'mjx-container',
      '.mwe-math-element',
      '.notion-text-equation-token',
      '.math-inline',
      '.katex',
      '.katex-mathml',
      'math',
    ];

    const candidates = Array.from(doc.body.querySelectorAll(selectors.join(',')));

    for (const el of candidates) {
      if (!el.isConnected) continue;
      if (
        el.hasAttribute('data-type') &&
        (el.getAttribute('data-type') === 'inline-math' ||
          el.getAttribute('data-type') === 'block-math')
      ) {
        continue;
      }

      const latex = extractLatexFromElement(el);
      if (!latex) {
        el.remove();
        continue;
      }

      const isBlock =
        el.matches('.katex-display, .math-block, div.math-display') ||
        el.getAttribute('display') === 'block' ||
        el.getAttribute('display') === 'true' ||
        Boolean(el.querySelector('math[display="block"], .katex-display'));

      const replacement = doc.createElement(isBlock ? 'div' : 'span');
      replacement.setAttribute('data-type', isBlock ? 'block-math' : 'inline-math');
      replacement.setAttribute('data-latex', latex);
      el.replaceWith(replacement);
    }

    // Remove any orphaned duplicate accessibility/visual layers
    doc.body
      .querySelectorAll('.katex-mathml, .katex-html, mjx-assistive-mml')
      .forEach((n) => n.remove());

    return doc.body.innerHTML;
  } catch {
    return html;
  }
}

/* ==================== EXISTING SAVED DOC HYDRATION ==================== */

/**
 * Recursively hydrates raw `$...$`, `$$...$$`, `\(...\)`, `\[...\]` strings inside
 * a ProseMirror JSON doc into `inlineMath` / `blockMath` nodes while skipping
 * `codeBlock` and text nodes carrying a `code` mark.
 */
export function hydrateMathInProseMirrorDoc(doc: ProseMirrorNode): ProseMirrorNode {
  function hasCodeMark(node: ProseMirrorNode): boolean {
    return Boolean(node.marks?.some((m) => m.type === 'code'));
  }

  function walkChildren(
    children: ProseMirrorNode[],
    allowBlockPromotion: boolean
  ): { nodes: ProseMirrorNode[]; changed: boolean } {
    let changed = false;
    const out: ProseMirrorNode[] = [];

    for (const child of children) {
      if (child.type === 'codeBlock' || child.type === 'inlineMath' || child.type === 'blockMath') {
        out.push(child);
        continue;
      }

      if (child.type === 'text' && typeof child.text === 'string' && !hasCodeMark(child)) {
        const segs = splitTextWithMath(child.text);
        if (segs) {
          changed = true;
          for (const seg of segs) {
            if (seg.kind === 'text') {
              if (seg.value.length > 0) {
                out.push({
                  ...child,
                  text: seg.value,
                });
              }
            } else {
              out.push({
                type: 'inlineMath',
                attrs: { latex: seg.value },
              });
            }
          }
          continue;
        }
        out.push(child);
        continue;
      }

      // Check if a standalone paragraph contains ONLY a single block math expression (`$$...$$` or `\[...\]`)
      if (
        allowBlockPromotion &&
        child.type === 'paragraph' &&
        Array.isArray(child.content) &&
        child.content.length === 1 &&
        child.content[0].type === 'text' &&
        typeof child.content[0].text === 'string' &&
        !hasCodeMark(child.content[0])
      ) {
        const trimmed = child.content[0].text.trim();
        const blockOnly =
          /^\$\$([\s\S]+?)\$\$$/.exec(trimmed) || /^\\\[([\s\S]+?)\\\]$/.exec(trimmed);
        if (blockOnly && blockOnly[1].trim()) {
          changed = true;
          out.push({
            type: 'blockMath',
            attrs: { latex: blockOnly[1].trim() },
          });
          continue;
        }
      }

      if (Array.isArray(child.content)) {
        const canPromoteChild =
          child.type === 'doc' ||
          child.type === 'blockquote' ||
          child.type === 'listItem' ||
          child.type === 'taskItem';
        const res = walkChildren(child.content, canPromoteChild);
        if (res.changed) {
          changed = true;
          out.push({ ...child, content: res.nodes });
        } else {
          out.push(child);
        }
      } else {
        out.push(child);
      }
    }

    return { nodes: out, changed };
  }

  if (!Array.isArray(doc.content)) return doc;
  const res = walkChildren(doc.content, true);
  return res.changed ? { ...doc, content: res.nodes } : doc;
}

/* ==================== PROSEMIRROR SLICE PASTE TRANSFORM ==================== */

function transformPastedSliceForMath(slice: Slice, schema: Schema): Slice {
  const inlineMathType = schema.nodes.inlineMath;
  const blockMathType = schema.nodes.blockMath;
  if (!inlineMathType) return slice;

  function transformFragment(fragment: Fragment, allowBlockPromotion: boolean): Fragment {
    const nextNodes: PMNode[] = [];
    let modified = false;

    fragment.forEach((child) => {
      if (
        child.type.name === 'codeBlock' ||
        child.type.name === 'inlineMath' ||
        child.type.name === 'blockMath'
      ) {
        nextNodes.push(child);
        return;
      }

      if (child.isText && child.text) {
        const hasCode = child.marks.some((m) => m.type.name === 'code');
        if (!hasCode) {
          const segs = splitTextWithMath(child.text);
          if (segs) {
            modified = true;
            for (const seg of segs) {
              if (seg.kind === 'text') {
                if (seg.value.length > 0) {
                  nextNodes.push(schema.text(seg.value, child.marks));
                }
              } else {
                nextNodes.push(inlineMathType.create({ latex: seg.value }));
              }
            }
            return;
          }
        }
        nextNodes.push(child);
        return;
      }

      // Promote standalone $$...$$ / \[...\] paragraph to blockMath
      if (
        allowBlockPromotion &&
        blockMathType &&
        child.type.name === 'paragraph' &&
        child.childCount === 1 &&
        child.firstChild?.isText &&
        child.firstChild.text &&
        !child.firstChild.marks.some((m) => m.type.name === 'code')
      ) {
        const trimmed = child.firstChild.text.trim();
        const blockOnly =
          /^\$\$([\s\S]+?)\$\$$/.exec(trimmed) || /^\\\[([\s\S]+?)\\\]$/.exec(trimmed);
        if (blockOnly && blockOnly[1].trim()) {
          modified = true;
          nextNodes.push(blockMathType.create({ latex: blockOnly[1].trim() }));
          return;
        }
      }

      if (child.content.size > 0) {
        const canPromoteChild =
          child.type.name === 'doc' ||
          child.type.name === 'blockquote' ||
          child.type.name === 'listItem' ||
          child.type.name === 'taskItem';
        const nextContent = transformFragment(child.content, canPromoteChild);
        if (nextContent !== child.content) {
          modified = true;
          nextNodes.push(child.copy(nextContent));
        } else {
          nextNodes.push(child);
        }
      } else {
        nextNodes.push(child);
      }
    });

    return modified ? Fragment.fromArray(nextNodes) : fragment;
  }

  const transformed = transformFragment(slice.content, true);
  if (transformed === slice.content) return slice;
  return new Slice(transformed, slice.openStart, slice.openEnd);
}

/* ==================== INTERACTIVE NODE VIEWS ==================== */

function InlineMathNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
}: NodeViewProps) {
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const [editing, setEditing] = useState(() => !latex.trim() && editor.isEditable);
  const [draft, setDraft] = useState(latex);
  const popoverRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const rendered = useMemo(() => renderKatexHtml(latex, false), [latex]);
  const livePreview = useMemo(
    () => (editing ? renderKatexHtml(draft, false) : null),
    [draft, editing]
  );

  useEffect(() => {
    if (!editing) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    function onOutsideDown(e: PointerEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as globalThis.Node)) {
        const trimmed = draft.trim();
        if (!trimmed) {
          deleteNode();
        } else {
          updateAttributes({ latex: trimmed });
          setEditing(false);
        }
      }
    }
    window.addEventListener('pointerdown', onOutsideDown, true);
    return () => window.removeEventListener('pointerdown', onOutsideDown, true);
  }, [deleteNode, draft, editing, updateAttributes]);

  function commitEdit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
    editor.commands.focus();
  }

  function insertSnippet(snippet: string) {
    const el = inputRef.current;
    if (!el) {
      setDraft((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + snippet + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <NodeViewWrapper
      as="span"
      ref={popoverRef}
      contentEditable={false}
      className="relative inline-block align-baseline mx-[1px]"
    >
      <span
        role={editor.isEditable ? 'button' : undefined}
        tabIndex={editor.isEditable ? 0 : undefined}
        aria-label={`Rumus matematika: ${latex || 'kosong'}`}
        data-tip={editor.isEditable ? 'Klik untuk ubah rumus LaTeX' : undefined}
        onClick={(e) => {
          if (!editor.isEditable) return;
          e.stopPropagation();
          setDraft(latex);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (!editor.isEditable) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setDraft(latex);
            setEditing(true);
          }
        }}
        className={`huds-math-inline inline-flex items-center px-1 py-0.5 rounded-[5px] transition-colors ${
          editor.isEditable ? 'cursor-pointer hover:bg-[var(--accent-soft)]/70' : ''
        } ${selected || editing ? 'ring-1.5 ring-[var(--accent)] bg-[var(--accent-soft)]/55' : ''}`}
      >
        {rendered.empty ? (
          <span className="text-xs italic text-[var(--text-secondary)]">Rumus...</span>
        ) : (
          <span dangerouslySetInnerHTML={{ __html: rendered.html }} />
        )}
      </span>

      {editing && editor.isEditable && (
        <span
          data-print-hide="true"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-0 top-[calc(100%+6px)] z-[75] w-[300px] max-w-[min(320px,calc(100vw-32px))] rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-2.5 flex flex-col gap-2 text-left"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Rumus LaTeX (Inline)
            </span>
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => deleteNode()}
                aria-label="Hapus rumus"
                className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <TrashIcon size={12} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!latex.trim()) deleteNode();
                  else setEditing(false);
                }}
                aria-label="Tutup editor rumus"
                className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <CloseIcon size={12} />
              </button>
            </span>
          </span>

          <span className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEdit();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  if (!latex.trim()) deleteNode();
                  else setEditing(false);
                }
              }}
              placeholder="Contoh: J_3 = Q_0 \cdot Q_1"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-[8px] bg-[var(--bg-sidebar)] border border-[var(--border-control)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              onClick={commitEdit}
              aria-label="Simpan rumus"
              className="h-8 px-2.5 rounded-[8px] bg-[var(--accent)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <CheckIcon size={13} />
              <span>OK</span>
            </button>
          </span>

          {livePreview && !livePreview.empty && (
            <span className="px-2.5 py-1.5 rounded-[8px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-center overflow-x-auto no-scrollbar">
              <span dangerouslySetInnerHTML={{ __html: livePreview.html }} />
            </span>
          )}

          <span className="flex flex-wrap gap-1">
            {QUICK_MATH_SNIPPETS.map((s) => (
              <button
                key={s.label}
                type="button"
                data-tip={s.tip}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertSnippet(s.insert)}
                className="px-1.5 h-6 rounded-[6px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {s.label}
              </button>
            ))}
          </span>
        </span>
      )}
    </NodeViewWrapper>
  );
}

function BlockMathNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  editor,
}: NodeViewProps) {
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const [editing, setEditing] = useState(() => !latex.trim() && editor.isEditable);
  const [draft, setDraft] = useState(latex);
  const boxRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const rendered = useMemo(() => renderKatexHtml(latex, true), [latex]);
  const livePreview = useMemo(
    () => (editing ? renderKatexHtml(draft, true) : null),
    [draft, editing]
  );

  useEffect(() => {
    if (!editing) return;
    const raf = requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [editing]);

  function commitEdit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
    editor.commands.focus();
  }

  function insertSnippet(snippet: string) {
    const el = textareaRef.current;
    if (!el) {
      setDraft((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + snippet + draft.slice(end);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <NodeViewWrapper
      ref={boxRef}
      contentEditable={false}
      className="my-3 select-none"
    >
      {editing && editor.isEditable ? (
        <div
          data-print-hide="true"
          onClick={(e) => e.stopPropagation()}
          className="rounded-[13px] bg-[var(--bg-elevated)] border border-[var(--accent)]/60 shadow-[var(--shadow-float)] p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Blok Persamaan LaTeX
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => deleteNode()}
                aria-label="Hapus blok rumus"
                className="h-7 px-2 rounded-[7px] text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1"
              >
                <TrashIcon size={12} />
                <span>Hapus</span>
              </button>
              <button
                type="button"
                onClick={commitEdit}
                className="h-7 px-2.5 rounded-[7px] bg-[var(--accent)] text-[var(--text-on-accent)] text-xs font-semibold inline-flex items-center gap-1"
              >
                <CheckIcon size={13} />
                <span>Selesai</span>
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                commitEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                if (!latex.trim()) deleteNode();
                else setEditing(false);
              }
            }}
            placeholder="Contoh: 2^n \ge \text{MOD}"
            className="w-full px-3 py-2 rounded-[9px] bg-[var(--bg-sidebar)] border border-[var(--border-control)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-y"
          />

          <div className="flex flex-wrap gap-1">
            {QUICK_MATH_SNIPPETS.map((s) => (
              <button
                key={s.label}
                type="button"
                data-tip={s.tip}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertSnippet(s.insert)}
                className="px-2 h-6 rounded-[6px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                {s.label}
              </button>
            ))}
          </div>

          {livePreview && !livePreview.empty && (
            <div className="px-3 py-2.5 rounded-[9px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar text-center">
              <div dangerouslySetInnerHTML={{ __html: livePreview.html }} />
            </div>
          )}
        </div>
      ) : (
        <div
          role={editor.isEditable ? 'button' : undefined}
          tabIndex={editor.isEditable ? 0 : undefined}
          aria-label={`Blok rumus: ${latex || 'kosong'}`}
          data-tip={editor.isEditable ? 'Klik untuk ubah persamaan LaTeX' : undefined}
          onClick={(e) => {
            if (!editor.isEditable) return;
            e.stopPropagation();
            setDraft(latex);
            setEditing(true);
          }}
          onKeyDown={(e) => {
            if (!editor.isEditable) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDraft(latex);
              setEditing(true);
            }
          }}
          className={`huds-math-block rounded-[11px] px-4 py-3 overflow-x-auto no-scrollbar text-center transition-colors ${
            editor.isEditable
              ? 'cursor-pointer hover:bg-[var(--accent-soft)]/45 border border-transparent hover:border-[var(--border-subtle)]'
              : ''
          } ${selected ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)]/35' : ''}`}
        >
          {rendered.empty ? (
            <span className="text-xs italic text-[var(--text-secondary)]">
              Klik untuk menulis persamaan LaTeX...
            </span>
          ) : (
            <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}

/* ==================== TIPTAP EXTENSIONS ==================== */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineMath: {
      insertInlineMath: (latex?: string) => ReturnType;
    };
    blockMath: {
      insertBlockMath: (latex?: string) => ReturnType;
    };
  }
}

export const InlineMathExtension = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? el.textContent ?? '',
        renderHTML: (attrs) => ({ 'data-latex': String(attrs.latex ?? '') }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="inline-math"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'inline-math' })];
  },

  renderText({ node }) {
    const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
    return latex ? `$${latex}$` : '';
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|[^\\$])\$([^\s$\n](?:[^$\n]*?[^\s$\n])?)\$$/,
        handler: ({ state, range, match }) => {
          const latex = (match[1] ?? '').trim();
          if (!latex) return null;
          if (/^\d+(?:[.,]\d+)?(?:\s+[A-Za-z]{2,})?$/.test(latex)) return null;
          const prefixLen = match[0].startsWith('$') ? 0 : 1;
          const from = range.from + prefixLen;
          const to = range.to;
          state.tr.replaceWith(from, to, this.type.create({ latex }));
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('hudsMathPasteTransform'),
        props: {
          transformPasted: (slice) =>
            transformPastedSliceForMath(slice, this.editor.schema),
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathNodeView);
  },
});

export const BlockMathExtension = Node.create({
  name: 'blockMath',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? el.textContent ?? '',
        renderHTML: (attrs) => ({ 'data-latex': String(attrs.latex ?? '') }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="block-math"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'block-math' })];
  },

  renderText({ node }) {
    const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
    return latex ? `$$${latex}$$` : '';
  },

  addCommands() {
    return {
      insertBlockMath:
        (latex = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$([^$\n]+?)\$\$$/,
        handler: ({ state, range, match }) => {
          const latex = (match[1] ?? '').trim();
          if (!latex) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex }));
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BlockMathNodeView);
  },
});
