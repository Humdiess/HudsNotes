import { Mark, mergeAttributes } from '@tiptap/react';

export interface NoteFontOption {
  id: 'sans' | 'comic' | 'serif' | 'mono';
  label: string;
  cssValue: string;
}

export const NOTE_FONT_OPTIONS: NoteFontOption[] = [
  {
    id: 'sans',
    label: 'Sans',
    cssValue: 'var(--font-jakarta), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'comic',
    label: 'Comic',
    cssValue: 'var(--font-comic-neue), "Comic Sans MS", "Comic Sans", cursive',
  },
  {
    id: 'serif',
    label: 'Serif',
    cssValue: 'Georgia, Cambria, "Times New Roman", Times, serif',
  },
  {
    id: 'mono',
    label: 'Mono',
    cssValue: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  },
];

export const TEXT_HIGHLIGHT_SWATCHES: Array<{
  label: string;
  color: string;
}> = [
  { label: 'Stabilo Kuning', color: '#FEF08A' },
  { label: 'Stabilo Hijau', color: '#BBF7D0' },
  { label: 'Stabilo Biru', color: '#BAE6FD' },
  { label: 'Stabilo Pink', color: '#FBCFE8' },
  { label: 'Stabilo Ungu', color: '#E9D5FF' },
  { label: 'Stabilo Oranye', color: '#FED7AA' },
];

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontFamilyMark: {
      setFontFamily: (fontFamily: string) => ReturnType;
      unsetFontFamily: () => ReturnType;
    };
  }
}

export const FontFamilyExtension = Mark.create({
  name: 'fontFamilyMark',

  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (element) => element.style.fontFamily || null,
        renderHTML: (attributes) => {
          if (!attributes.fontFamily) return {};
          return { style: `font-family: ${attributes.fontFamily}` };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[style*="font-family"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setFontFamily:
        (fontFamily: string) =>
        ({ commands }) => {
          return commands.setMark(this.name, { fontFamily });
        },
      unsetFontFamily:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
        },
    };
  },
});
