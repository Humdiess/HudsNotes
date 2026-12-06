'use client';

import { useState } from 'react';
import CodeBlock from '@tiptap/extension-code-block';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { CheckIcon, CloseIcon, CopyIcon } from '@/components/icons/Icons';

function SmartCodeBlockView({ node, deleteNode, editor }: NodeViewProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  }

  return (
    <NodeViewWrapper className="group relative my-3">
      <div
        contentEditable={false}
        className="absolute right-2 top-2 z-10 flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity"
      >
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Salin isi blok kode"
          title="Salin kode"
          className="h-7 px-2 rounded-[7px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1"
        >
          {copied ? <CheckIcon size={12} className="text-[var(--accent)]" /> : <CopyIcon size={12} />}
          <span>{copied ? 'Disalin' : 'Salin'}</span>
        </button>

        {editor.isEditable && (
          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label="Hapus blok kode"
            title="Hapus blok kode"
            className="w-7 h-7 rounded-[7px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center justify-center"
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>

      <pre className="!my-0 pr-24">
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  );
}

export const SmartCodeBlockExtension = CodeBlock.extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Backspace: () => {
        const { selection } = this.editor.state;
        const { $from, empty } = selection;
        if (!empty || $from.parent.type.name !== this.name) {
          return false;
        }
        // If code block is empty OR cursor is right at index 0 -> immediately lift/remove code block!
        if ($from.parent.textContent.length === 0 || $from.parentOffset === 0) {
          return this.editor.commands.toggleCodeBlock();
        }
        return false;
      },
      Escape: () => {
        if (!this.editor.isActive(this.name)) return false;
        return this.editor.commands.exitCode();
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(SmartCodeBlockView);
  },
});
