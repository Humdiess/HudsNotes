'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import type { NoteRecord, ProseMirrorNode, TableStyle } from '@/types/note';
import { SketchBlockExtension } from '@/components/editor/SketchBlockExtension';
import { SlashMenu } from '@/components/editor/SlashMenu';
import {
  createEmptySketchScene,
  getTodayIndonesianDate,
} from '@/lib/templates';
import {
  BulletListIcon,
  ChecklistIcon,
  CodeIcon,
  CopyIcon,
  DownloadIcon,
  FocusIcon,
  ImageIcon,
  MoreIcon,
  PinIcon,
  RestoreIcon,
  SidebarIcon,
  SketchIcon,
  TableIcon,
  TrashIcon,
} from '@/components/icons/Icons';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

interface NoteEditorProps {
  note: NoteRecord;
  saveStatus: SaveStatus;
  isSidebarOpen: boolean;
  isFocusMode: boolean;
  mobileMenuTriggerRef: React.RefObject<HTMLButtonElement | null>;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onToggleFocusMode: () => void;
  onTitleChange: (title: string) => void;
  onContentChange: (content: ProseMirrorNode) => void;
  onTogglePin: () => void;
  onToggleTableStyle: () => void;
  onDuplicateNote: () => void;
  onTrashNote: () => void;
  onRestoreNote: () => void;
  onPermanentDeleteRequest: () => void;
  onExportMarkdown: () => void;
  onCopyPlainText: () => void;
  onRetrySave: () => void;
  onNotify: (message: string, tone?: 'neutral' | 'error') => void;
}

interface SlashState {
  active: boolean;
  query: string;
  rangeFrom: number;
  rangeTo: number;
  position: { top: number; left: number };
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function formatUpdatedDate(iso: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function NoteEditor({
  note,
  saveStatus,
  isSidebarOpen,
  isFocusMode,
  mobileMenuTriggerRef,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onToggleFocusMode,
  onTitleChange,
  onContentChange,
  onTogglePin,
  onToggleTableStyle,
  onDuplicateNote,
  onTrashNote,
  onRestoreNote,
  onPermanentDeleteRequest,
  onExportMarkdown,
  onCopyPlainText,
  onRetrySave,
  onNotify,
}: NoteEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [wordCount, setWordCount] = useState(() => countWords(note.plainText));
  const [inTable, setInTable] = useState(false);
  const [slash, setSlash] = useState<SlashState>({
    active: false,
    query: '',
    rangeFrom: 0,
    rangeTo: 0,
    position: { top: 0, left: 0 },
  });

  const uploadAndInsertImage = useCallback(
    async (file: File, editorInstance: ReturnType<typeof useEditor>) => {
      if (!editorInstance || note.isTrashed) return;
      if (!file.type.startsWith('image/')) {
        onNotify('Hanya file gambar (PNG, JPG, WEBP, GIF) yang didukung.', 'error');
        return;
      }

      setIsUploadingImage(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
        });
        const payload = (await res.json()) as {
          data?: { url?: string };
          error?: { message?: string };
        };

        if (!res.ok || !payload.data?.url) {
          onNotify(payload.error?.message || 'Gagal mengunggah gambar.', 'error');
          return;
        }

        const altName = file.name
          ? file.name.replace(/\.[^.]+$/, '')
          : 'Gambar catatan';
        editorInstance
          .chain()
          .focus()
          .setImage({ src: payload.data.url, alt: altName })
          .createParagraphNear()
          .run();
      } catch {
        onNotify('Koneksi terganggu saat mengunggah gambar.', 'error');
      } finally {
        setIsUploadingImage(false);
      }
    },
    [note.isTrashed, onNotify]
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: !note.isTrashed,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Highlight.configure({ multicolor: false }),
      Link.configure({
        openOnClick: true,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
          target: '_blank',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({
        inline: false,
        allowBase64: true,
      }),
      Placeholder.configure({
        placeholder:
          'Mulai ketik bebas di sini... ketik "/" untuk sisipkan tabel, coretan, atau gambar.',
      }),
      SketchBlockExtension,
    ],
    content: note.content,
    editorProps: {
      attributes: {
        class: 'huds-editor',
        'aria-label': 'Isi catatan',
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              void uploadAndInsertImage(file, editor);
              return true;
            }
          }
        }
        return false;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (moved) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFile = Array.from(files).find((f) =>
          f.type.startsWith('image/')
        );
        if (!imageFile) return false;
        event.preventDefault();
        void uploadAndInsertImage(imageFile, editor);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON() as ProseMirrorNode;
      onContentChange(json);
      setWordCount(countWords(ed.getText()));
      setInTable(ed.isActive('table'));

      // Detect "/" slash trigger on current text block
      const { selection } = ed.state;
      if (!selection.empty) {
        setSlash((prev) => (prev.active ? { ...prev, active: false } : prev));
        return;
      }

      const $from = selection.$from;
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        undefined,
        '\ufffc'
      );
      const match = /(?:^|\s)\/([a-zA-Z0-9-]{0,20})$/.exec(textBefore);

      if (match && !ed.isActive('codeBlock')) {
        const tokenLength = match[1].length + 1; // "/" + query
        const rangeTo = selection.from;
        const rangeFrom = rangeTo - tokenLength;
        const coords = ed.view.coordsAtPos(rangeTo);
        const top = Math.min(coords.bottom + 8, window.innerHeight - 280);
        const left = Math.min(Math.max(16, coords.left), window.innerWidth - 290);
        setSlash({
          active: true,
          query: match[1],
          rangeFrom,
          rangeTo,
          position: { top: Math.max(64, top), left },
        });
      } else {
        setSlash((prev) => (prev.active ? { ...prev, active: false } : prev));
      }
    },
    onSelectionUpdate: ({ editor: ed }) => {
      setInTable(ed.isActive('table'));
    },
  });

  // Keep editable synced if note moves to/from trash
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!note.isTrashed);
  }, [editor, note.isTrashed]);

  // Auto-focus editor body on brand-new blank notes so typing starts immediately
  useEffect(() => {
    if (!editor || note.isTrashed) return;
    if (!note.title.trim() && !note.plainText.trim() && !note.hasSketch) {
      const id = requestAnimationFrame(() => {
        editor.commands.focus('start');
      });
      return () => cancelAnimationFrame(id);
    }
  }, [editor, note.hasSketch, note.id, note.isTrashed, note.plainText, note.title]);

  // Close overflow menu on click outside or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    }
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  const insertSketchBlock = useCallback(() => {
    if (!editor || note.isTrashed) return;
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'sketchBlock',
          attrs: { height: 380, scene: createEmptySketchScene() },
        },
        { type: 'paragraph' },
      ])
      .run();
  }, [editor, note.isTrashed]);

  const insertTable = useCallback(() => {
    if (!editor || note.isTrashed) return;
    editor
      .chain()
      .focus()
      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
      .run();
  }, [editor, note.isTrashed]);

  const handleSlashSelect = useCallback(
    (actionId: string) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .deleteRange({ from: slash.rangeFrom, to: slash.rangeTo })
        .run();
      setSlash((prev) => ({ ...prev, active: false }));

      switch (actionId) {
        case 'table':
          insertTable();
          break;
        case 'sketch':
          insertSketchBlock();
          break;
        case 'image':
          fileInputRef.current?.click();
          break;
        case 'checklist':
          editor.chain().focus().toggleTaskList().run();
          break;
        case 'heading2':
          editor.chain().focus().toggleHeading({ level: 2 }).run();
          break;
        case 'bullet':
          editor.chain().focus().toggleBulletList().run();
          break;
        case 'quote':
          editor.chain().focus().toggleBlockquote().run();
          break;
        case 'code':
          editor.chain().focus().toggleCodeBlock().run();
          break;
        case 'divider':
          editor.chain().focus().setHorizontalRule().run();
          break;
        case 'date':
          editor.chain().focus().insertContent(getTodayIndonesianDate()).run();
          break;
        default:
          break;
      }
    },
    [editor, insertSketchBlock, insertTable, slash.rangeFrom, slash.rangeTo]
  );

  function handleCanvasBackdropClick(e: React.MouseEvent<HTMLDivElement>) {
    if (note.isTrashed || !editor) return;
    if (e.target === e.currentTarget) {
      editor.chain().focus('end').run();
    }
  }

  const tableStyleClass: Record<TableStyle, string> = {
    comic: 'table-style-comic',
    clean: 'table-style-clean',
  };

  return (
    <div
      className={`flex-1 min-w-0 flex flex-col h-dvh bg-[var(--bg-canvas)] relative ${tableStyleClass[note.tableStyle]}`}
      onDragOver={(e) => {
        if (note.isTrashed) return;
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDraggingFile(false);
      }}
      onDrop={(e) => {
        setIsDraggingFile(false);
        if (note.isTrashed) return;
        const file = Array.from(e.dataTransfer.files).find((f) =>
          f.type.startsWith('image/')
        );
        if (file) {
          e.preventDefault();
          void uploadAndInsertImage(file, editor);
        }
      }}
    >
      {/* Hidden File Input for Image Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        aria-label="Unggah gambar ke catatan"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void uploadAndInsertImage(file, editor);
          }
          e.target.value = '';
        }}
      />

      {/* Top Quiet Header Bar */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-13 border-b border-[var(--border-subtle)]/70 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Mobile labeled sidebar trigger (R-03, antislop-layoutmobile) */}
          <button
            ref={mobileMenuTriggerRef}
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Buka daftar catatan"
            className="md:hidden inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-[10px] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <SidebarIcon size={17} />
            <span>Catatan</span>
          </button>

          {/* Desktop sidebar toggle */}
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            aria-expanded={isSidebarOpen}
            aria-label={isSidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
            title="Sembunyikan / tampilkan sidebar (Ctrl+\)"
            className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <SidebarIcon size={17} />
          </button>

          {/* Real Live Save Status */}
          <div className="text-xs text-[var(--text-secondary)] pl-1 truncate">
            {saveStatus === 'saving' ? (
              <span>Menyimpan...</span>
            ) : saveStatus === 'error' ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--danger)] font-medium">
                <span>Gagal simpan</span>
                <button
                  type="button"
                  onClick={onRetrySave}
                  className="underline font-semibold"
                >
                  Coba lagi
                </button>
              </span>
            ) : isUploadingImage ? (
              <span>Mengunggah gambar...</span>
            ) : (
              <span>Tersimpan</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!note.isTrashed && (
            <>
              <button
                type="button"
                onClick={onTogglePin}
                aria-pressed={note.isPinned}
                aria-label={note.isPinned ? 'Lepas sematan' : 'Sematkan catatan'}
                title={note.isPinned ? 'Lepas sematan' : 'Sematkan'}
                className={`w-9 h-9 inline-flex items-center justify-center rounded-[9px] transition-colors ${
                  note.isPinned
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PinIcon size={17} filled={note.isPinned} />
              </button>

              <button
                type="button"
                onClick={onToggleFocusMode}
                aria-pressed={isFocusMode}
                aria-label={isFocusMode ? 'Keluar mode fokus' : 'Mode fokus'}
                title={isFocusMode ? 'Keluar mode fokus' : 'Mode fokus'}
                className={`hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-[9px] transition-colors ${
                  isFocusMode
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FocusIcon size={17} />
              </button>
            </>
          )}

          {/* Overflow Actions Menu */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="Opsi catatan lainnya"
              className="w-9 h-9 inline-flex items-center justify-center rounded-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <MoreIcon size={18} />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                aria-label="Menu opsi catatan"
                className="absolute right-0 mt-1.5 z-[60] w-56 rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-1.5 space-y-0.5"
              >
                {!note.isTrashed && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onToggleTableStyle();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                    >
                      <TableIcon size={15} className="text-[var(--accent)]" />
                      <span>
                        Tabel: {note.tableStyle === 'comic' ? 'Comic Sans' : 'Rapi'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onDuplicateNote();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                    >
                      <CopyIcon size={15} className="text-[var(--text-secondary)]" />
                      <span>Duplikat catatan</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onCopyPlainText();
                  }}
                  className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <CopyIcon size={15} className="text-[var(--text-secondary)]" />
                  <span>Salin teks biasa</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onExportMarkdown();
                  }}
                  className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                >
                  <DownloadIcon size={15} className="text-[var(--text-secondary)]" />
                  <span>Unduh Markdown (.md)</span>
                </button>

                <div className="my-1 border-t border-[var(--border-subtle)]" />

                {note.isTrashed ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onRestoreNote();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                    >
                      <RestoreIcon size={15} className="text-[var(--accent)]" />
                      <span>Pulihkan catatan</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onPermanentDeleteRequest();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                    >
                      <TrashIcon size={15} />
                      <span>Hapus permanen</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onTrashNote();
                    }}
                    className="w-full min-h-[38px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                  >
                    <TrashIcon size={15} />
                    <span>Pindah ke Sampah</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Trashed Notice Banner */}
      {note.isTrashed && (
        <div className="px-4 py-2.5 bg-[var(--danger-soft)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-[var(--danger)] font-medium">
            Catatan ini berada di Sampah dan hanya bisa dibaca.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRestoreNote}
              className="min-h-[36px] px-3 rounded-[9px] bg-[var(--bg-elevated)] border border-[var(--border-control)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              Pulihkan
            </button>
            <button
              type="button"
              onClick={onPermanentDeleteRequest}
              className="min-h-[36px] px-3 rounded-[9px] bg-[var(--danger)] text-white text-xs font-semibold"
            >
              Hapus permanen
            </button>
          </div>
        </div>
      )}

      {/* Drag & Drop Image Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-[75] bg-[var(--accent)]/12 border-2 border-dashed border-[var(--accent)] flex items-center justify-center">
          <div className="rounded-[16px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-6 py-4 shadow-[var(--shadow-popover)]">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Lepas gambar di sini untuk menyisipkannya ke catatan
            </p>
          </div>
        </div>
      )}

      {/* Spacious Writing Sheet (click anywhere below content to type immediately) */}
      <main
        id="main-content"
        tabIndex={-1}
        onClick={handleCanvasBackdropClick}
        className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 lg:px-14 pt-6 sm:pt-9 pb-32 cursor-text"
      >
        <div
          className="mx-auto w-full max-w-[780px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && editor && !note.isTrashed) {
              editor.chain().focus('end').run();
            }
          }}
        >
          {/* Optional Frictionless Note Title */}
          <h1 className="sr-only">
            {note.title.trim() || 'Catatan baru'}
          </h1>
          <label htmlFor="note-title-input" className="sr-only">
            Judul catatan
          </label>
          <input
            id="note-title-input"
            type="text"
            readOnly={note.isTrashed}
            value={note.title}
            onChange={(e) => onTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && editor) {
                e.preventDefault();
                editor.chain().focus('start').run();
              }
            }}
            placeholder="Judul catatan (opsional)"
            className="w-full bg-transparent border-0 p-0 text-[clamp(1.6rem,1.35rem+0.95vw,2.2rem)] font-bold tracking-[-0.025em] leading-tight text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/55 focus:outline-none"
          />

          {/* Quiet Real Metadata Strip */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 mb-6 text-xs text-[var(--text-secondary)]">
            <span>Diubah {formatUpdatedDate(note.updatedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{wordCount} kata</span>
            {note.tags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex flex-wrap gap-1">
                  {note.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-1.5 py-0.5 rounded-[6px] bg-[var(--bg-sidebar)] text-[var(--text-secondary)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </span>
              </>
            )}
          </div>

          {/* Contextual Table Controls (only appears when cursor is inside a table) */}
          {editor && inTable && !note.isTrashed && (
            <div
              role="toolbar"
              aria-label="Kontrol tabel"
              className="mb-3 inline-flex flex-wrap items-center gap-1 p-1.5 rounded-[12px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]"
            >
              <button
                type="button"
                onClick={() => editor.chain().focus().addRowAfter().run()}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                + Baris
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().addColumnAfter().run()}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
              >
                + Kolom
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteRow().run()}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
              >
                - Baris
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteColumn().run()}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
              >
                - Kolom
              </button>
              <span aria-hidden="true" className="w-px h-4 bg-[var(--border-subtle)] mx-0.5" />
              <button
                type="button"
                onClick={onToggleTableStyle}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] font-comic-note"
              >
                Gaya: {note.tableStyle === 'comic' ? 'Comic Sans' : 'Rapi'}
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteTable().run()}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                Hapus tabel
              </button>
            </div>
          )}

          {/* Freeform Rich Editor Body */}
          <EditorContent editor={editor} />
        </div>
      </main>

      {/* Slash Command Popover */}
      {slash.active && (
        <SlashMenu
          query={slash.query}
          position={slash.position}
          onSelect={handleSlashSelect}
          onClose={() => setSlash((prev) => ({ ...prev, active: false }))}
        />
      )}

      {/* Lightweight Floating Bottom Action Pill (Apple iOS 26 / macOS 26 material, R-10) */}
      {editor && !note.isTrashed && (
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 md:left-auto md:right-auto md:absolute md:bottom-4 md:inset-x-0 z-[50] flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-0">
          <div
            role="toolbar"
            aria-label="Alat penulisan cepat"
            className="floating-chrome pointer-events-auto max-w-full overflow-x-auto rounded-[15px] px-2 py-1.5 flex items-center gap-0.5"
          >
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              aria-label="Tebal"
              aria-pressed={editor.isActive('bold')}
              title="Tebal (Ctrl+B)"
              className={`min-w-[38px] min-h-[38px] px-2 rounded-[9px] text-sm font-bold transition-colors ${
                editor.isActive('bold')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              B
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              aria-label="Miring"
              aria-pressed={editor.isActive('italic')}
              title="Miring (Ctrl+I)"
              className={`min-w-[38px] min-h-[38px] px-2 rounded-[9px] text-sm italic font-serif transition-colors ${
                editor.isActive('italic')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              I
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              aria-label="Garis bawah"
              aria-pressed={editor.isActive('underline')}
              title="Garis bawah (Ctrl+U)"
              className={`min-w-[38px] min-h-[38px] px-2 rounded-[9px] text-sm underline transition-colors ${
                editor.isActive('underline')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              U
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHighlight().run()}
              aria-label="Sorot teks"
              aria-pressed={editor.isActive('highlight')}
              title="Sorot teks"
              className={`min-w-[38px] min-h-[38px] px-2 rounded-[9px] text-xs font-semibold transition-colors ${
                editor.isActive('highlight')
                  ? 'bg-[var(--bg-highlight)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              Hl
            </button>
            <button
              type="button"
              onClick={() =>
                editor.chain().focus().toggleHeading({ level: 2 }).run()
              }
              aria-label="Judul bagian"
              aria-pressed={editor.isActive('heading', { level: 2 })}
              title="Judul bagian"
              className={`min-w-[38px] min-h-[38px] px-2 rounded-[9px] text-xs font-bold transition-colors ${
                editor.isActive('heading', { level: 2 })
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              H2
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              aria-label="Daftar poin"
              aria-pressed={editor.isActive('bulletList')}
              title="Daftar poin"
              className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[9px] transition-colors ${
                editor.isActive('bulletList')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BulletListIcon size={17} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleTaskList().run()}
              aria-label="Checklist tugas"
              aria-pressed={editor.isActive('taskList')}
              title="Checklist tugas"
              className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[9px] transition-colors ${
                editor.isActive('taskList')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ChecklistIcon size={17} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleCodeBlock().run()}
              aria-label="Blok kode"
              aria-pressed={editor.isActive('codeBlock')}
              title="Blok kode"
              className={`hidden sm:inline-flex w-[38px] h-[38px] items-center justify-center rounded-[9px] transition-colors ${
                editor.isActive('codeBlock')
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <CodeIcon size={17} />
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-px bg-[var(--border-subtle)] shrink-0"
            />

            <button
              type="button"
              onClick={insertTable}
              aria-label="Sisipkan tabel Comic Sans"
              title="Sisipkan tabel"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-[9px] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 transition-colors"
            >
              <TableIcon size={16} className="text-[var(--accent)]" />
              <span className="hidden sm:inline">Tabel</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Sisipkan gambar"
              title="Sisipkan gambar (atau paste Ctrl+V)"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-[9px] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 transition-colors"
            >
              <ImageIcon size={16} className="text-[var(--accent)]" />
              <span className="hidden sm:inline">Gambar</span>
            </button>

            <button
              type="button"
              onClick={insertSketchBlock}
              aria-label="Sisipkan kanvas coret-coret"
              title="Sisipkan kanvas coret-coret (Excalidraw)"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[9px] text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-on-accent)] shrink-0 transition-colors"
            >
              <SketchIcon size={16} />
              <span>Coret</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
