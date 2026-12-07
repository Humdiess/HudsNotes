'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { DOMParser as ProseMirrorDOMParser, Slice } from '@tiptap/pm/model';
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
import type {
  CanvasImageItem,
  CanvasTableItem,
  CanvasTextBox,
  CollaboratorPresence,
  EraserMode,
  FolderRecord,
  LiveCursorState,
  NoteRecord,
  PenPreset,
  ProseMirrorNode,
  SelectMode,
  SketchElement,
  SketchPaperStyle,
  SketchPoint,
  SketchShapeKind,
  StabilizerLevel,
  UnifiedNoteDoc,
} from '@/types/note';
import { normalizeToUnifiedDoc } from '@/lib/validation';
import { getTodayIndonesianDate } from '@/lib/templates';
import type { RealtimeStatus } from '@/lib/useRealtimeCollab';
import { SlashMenu } from '@/components/editor/SlashMenu';
import { SmartCodeBlockExtension } from '@/components/editor/SmartCodeBlockExtension';
import {
  BlockMathExtension,
  hydrateMathInProseMirrorDoc,
  InlineMathExtension,
} from '@/components/editor/MathExtension';
import {
  cleanUniversalPastedHTML,
  htmlHasRichSemantics,
  looksLikeRawMarkdown,
  markdownToCleanHtml,
} from '@/lib/smartPaste';
import {
  FontFamilyExtension,
  NOTE_FONT_OPTIONS,
  TEXT_HIGHLIGHT_SWATCHES,
} from '@/components/editor/FontFamilyExtension';
import { buildFlatFolderTree } from '@/components/Sidebar';
import { FloatingTextBox } from '@/components/canvas/FloatingTextBox';
import { FloatingImageItem } from '@/components/canvas/FloatingImageItem';
import { FloatingTableItem } from '@/components/canvas/FloatingTableItem';
import {
  getElementBounds,
  normalizeAngleDeg,
  QUICK_INK_COLORS,
  resolveInkColor,
  rotateElementAroundCenter,
  rotatePointAround,
  scaleElementInBox,
  translateElement,
  type RectBox,
} from '@/components/canvas/ink-geometry';
import {
  ColorPalettePopover,
  ShapePickerPopover,
} from '@/components/canvas/ColorAndShapePopovers';
import {
  clampFloatingPosition,
  ToolbarDragHandle,
  ToolbarLayoutMenu,
  ToolbarSnapPreview,
  useToolbarLayout,
  type SnapDragState,
} from '@/components/canvas/MovableToolbarShell';
import {
  countSelected,
  EMPTY_SELECTION,
  InkOverlayCanvas,
  type InkToolId,
  type MultiSelection,
  type ResizeGroupSnapshot,
} from '@/components/canvas/InkOverlayCanvas';
import { useTheme } from '@/components/ThemeProvider';
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BulletListIcon,
  ChecklistIcon,
  ClearHighlightIcon,
  CodeIcon,
  CopyIcon,
  CursorIcon,
  DownloadIcon,
  EraserIcon,
  EraserPartialIcon,
  EraserWholeIcon,
  FocusIcon,
  FolderIcon,
  HandPanIcon,
  HighlighterIcon,
  ImageIcon,
  LassoIcon,
  MarkerTipIcon,
  MarqueeBoxIcon,
  MathSigmaIcon,
  MoreIcon,
  PdfIcon,
  PencilTipIcon,
  PenIcon,
  PinIcon,
  PlusIcon,
  RedoIcon,
  RenderStyleIcon,
  SelectAllIcon,
  ShapeFillIcon,
  StabilizerIcon,
  RestoreIcon,
  ShapesIcon,
  ShareIcon,
  SidebarIcon,
  TableIcon,
  TextToolIcon,
  TrashIcon,
  TypeCursorIcon,
  UndoIcon,
} from '@/components/icons/Icons';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

type DockMode = 'type' | 'textbox' | InkToolId;

interface UnifiedNoteCanvasProps {
  note: NoteRecord;
  folders: FolderRecord[];
  saveStatus: SaveStatus;
  isReadOnly?: boolean;
  isSharedView?: boolean;
  shareTokenForUpload?: string;
  remoteSyncVersion?: number;
  realtimeStatus?: RealtimeStatus;
  collaborators?: CollaboratorPresence[];
  remoteCursors?: LiveCursorState[];
  remoteLiveStrokes?: SketchElement[];
  isSidebarOpen: boolean;
  isFocusMode: boolean;
  hideSidebarToggle?: boolean;
  mobileMenuTriggerRef: React.RefObject<HTMLButtonElement | null>;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onToggleFocusMode: () => void;
  onTitleChange: (title: string) => void;
  onDocChange: (nextDoc: UnifiedNoteDoc) => void;
  onCursorMove?: (x: number, y: number) => void;
  onLiveStroke?: (stroke: SketchElement | null) => void;
  onOpenShare?: () => void;
  onMoveFolder: (folderId: string | null) => void;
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

const SHAPE_KINDS = new Set<string>([
  'rect',
  'roundedRect',
  'ellipse',
  'triangle',
  'diamond',
  'star',
  'heart',
  'callout',
  'line',
  'dashedLine',
  'arrow',
  'doubleArrow',
]);

const PEN_PRESETS: Array<{ id: PenPreset; label: string }> = [
  { id: 'pen', label: 'Pena' },
  { id: 'marker', label: 'Spidol' },
  { id: 'pencil', label: 'Pensil' },
];

const STABILIZER_LABELS: Record<StabilizerLevel, string> = {
  off: 'Off',
  soft: 'Halus',
  strong: 'Maks',
};

function isInkTool(mode: DockMode): mode is InkToolId {
  return mode !== 'type' && mode !== 'textbox';
}

function isShapeTool(mode: DockMode): mode is SketchShapeKind {
  return SHAPE_KINDS.has(mode);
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

function countWords(text: string): number {
  const cleaned = text.trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

interface CanvasClipboardData {
  strokes: SketchElement[];
  textBoxes: CanvasTextBox[];
  images: CanvasImageItem[];
  tables: CanvasTableItem[];
  pasteCount: number;
}

// Shared across notes so Ctrl+C -> Ctrl+V works within a note and across notes
let sharedCanvasClipboard: CanvasClipboardData | null = null;

export function UnifiedNoteCanvas({
  note,
  folders,
  saveStatus,
  isReadOnly = false,
  isSharedView = false,
  shareTokenForUpload,
  remoteSyncVersion = 0,
  realtimeStatus = 'local',
  collaborators = [],
  remoteCursors = [],
  remoteLiveStrokes = [],
  isSidebarOpen,
  isFocusMode,
  hideSidebarToggle = false,
  mobileMenuTriggerRef,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onToggleFocusMode,
  onTitleChange,
  onDocChange,
  onCursorMove,
  onLiveStroke,
  onOpenShare,
  onMoveFolder,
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
}: UnifiedNoteCanvasProps) {
  const { theme } = useTheme();
  const unified = useMemo(() => normalizeToUnifiedDoc(note.content), [note.content]);
  const hydratedBaseDoc = useMemo(
    () => hydrateMathInProseMirrorDoc(unified.baseDoc),
    [unified.baseDoc]
  );
  const unifiedRef = useRef<UnifiedNoteDoc>(unified);
  useEffect(() => {
    unifiedRef.current = unified;
  }, [unified]);

  const workspaceAreaRef = useRef<HTMLDivElement>(null);
  const mainBarRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);

  const { layout: toolbarLayout, updateLayout: updateToolbarLayout } = useToolbarLayout();
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const [workspaceSize, setWorkspaceSize] = useState({ width: 960, height: 700 });
  const [toolbarDrag, setToolbarDrag] = useState<SnapDragState>({
    active: false,
    x: 0,
    y: 0,
    snapEdge: null,
  });

  const [mode, setMode] = useState<DockMode>('type');
  const [lastShape, setLastShape] = useState<SketchShapeKind>('arrow');
  const [penPreset, setPenPreset] = useState<PenPreset>('pen');
  const [stabilizer, setStabilizer] = useState<StabilizerLevel>('soft');
  const [eraserMode, setEraserMode] = useState<EraserMode>('partial');
  const [eraserRadius, setEraserRadius] = useState<number>(22);
  const [selectMode, setSelectMode] = useState<SelectMode>('lasso');
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);

  const [showShapePopover, setShowShapePopover] = useState(false);
  const [showColorPopover, setShowColorPopover] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);

  const [strokeColor, setStrokeColor] = useState<string>('auto');
  const [strokeWidth, setStrokeWidth] = useState<number>(3.5);
  const [selection, setSelection] = useState<MultiSelection>(EMPTY_SELECTION);
  const [zoom, setZoom] = useState<number>(1);
  const [isPanMode, setIsPanMode] = useState<boolean>(false);
  const [spaceHeld, setSpaceHeld] = useState<boolean>(false);
  const [isPanningDrag, setIsPanningDrag] = useState<boolean>(false);
  const readOnly = Boolean(isReadOnly || note.isTrashed);

  const [undoStack, setUndoStack] = useState<SketchElement[][]>([]);
  const [redoStack, setRedoStack] = useState<SketchElement[][]>([]);
  const [freshTextBoxId, setFreshTextBoxId] = useState<string | null>(null);

  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [paperPickerOpen, setPaperPickerOpen] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [sheetMetrics, setSheetMetrics] = useState({ width: 780, height: 780 });
  const [wordCount, setWordCount] = useState(() => countWords(note.plainText));

  const [slash, setSlash] = useState<SlashState>({
    active: false,
    query: '',
    rangeFrom: 0,
    rangeTo: 0,
    position: { top: 0, left: 0 },
  });

  const emitDoc = useCallback(
    (updater: (prev: UnifiedNoteDoc) => UnifiedNoteDoc) => {
      const next = updater(unifiedRef.current);
      unifiedRef.current = next;
      onDocChange(next);
    },
    [onDocChange]
  );

  // Measure workspace bounds so free-floating toolbar stays clamped inside viewport
  useEffect(() => {
    const area = workspaceAreaRef.current;
    if (!area) return;
    const syncArea = () => {
      setWorkspaceSize({
        width: Math.max(240, Math.floor(area.clientWidth)),
        height: Math.max(240, Math.floor(area.clientHeight)),
      });
    };
    syncArea();
    const ro = new ResizeObserver(syncArea);
    ro.observe(area);
    return () => ro.disconnect();
  }, []);

  // Measure unified sheet so full-page ink overlay covers everything accurately
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const syncSize = () => {
      setSheetMetrics({
        width: Math.max(300, Math.floor(el.clientWidth)),
        height: Math.max(unifiedRef.current.minHeight, Math.floor(el.scrollHeight)),
      });
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    unified.minHeight,
    unified.images.length,
    unified.tables.length,
    unified.textBoxes.length,
  ]);

  const placeFloatingImage = useCallback(
    async (file: File, dropCoords?: { x: number; y: number }) => {
      if (readOnly) return;
      if (!file.type.startsWith('image/')) {
        onNotify('Hanya file gambar (PNG, JPG, WEBP, GIF) yang didukung.', 'error');
        return;
      }

      setIsUploadingImage(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const uploadHeaders: Record<string, string> = {};
        if (shareTokenForUpload) {
          uploadHeaders['x-share-token'] = shareTokenForUpload;
        }
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: uploadHeaders,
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

        const src = payload.data.url;
        const alt = file.name
          ? file.name.replace(/\.[^.]+$/, '')
          : 'Gambar tempelan';

        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new window.Image();
          img.onload = () => {
            const maxW = Math.min(440, Math.max(220, sheetMetrics.width - 48));
            const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
            resolve({
              w: Math.max(120, Math.round(img.naturalWidth * scale)),
              h: Math.max(80, Math.round(img.naturalHeight * scale)),
            });
          };
          img.onerror = () => resolve({ w: 320, h: 220 });
          img.src = src;
        });

        const scrollTop = (scrollRef.current?.scrollTop ?? 0) / zoom;
        const offset = (unifiedRef.current.images.length % 5) * 18;
        const x = dropCoords
          ? Math.max(12, Math.round(dropCoords.x - dims.w / 2))
          : Math.max(20, Math.round(28 + offset));
        const y = dropCoords
          ? Math.max(16, Math.round(dropCoords.y - 20))
          : Math.max(140, Math.round(scrollTop + 140 + offset));

        const nextImg: CanvasImageItem = {
          id: crypto.randomUUID(),
          x,
          y,
          width: dims.w,
          height: dims.h,
          src,
          alt,
          zIndex: 20,
        };

        emitDoc((prev) => ({
          ...prev,
          images: [...prev.images, nextImg],
          minHeight: Math.max(prev.minHeight, y + dims.h + 180),
        }));
        onNotify('Gambar ditempel ke kanvas');
      } catch {
        onNotify('Koneksi terganggu saat mengunggah gambar.', 'error');
      } finally {
        setIsUploadingImage(false);
      }
    },
    [emitDoc, onNotify, readOnly, shareTokenForUpload, sheetMetrics.width, zoom]
  );

  const insertFloatingTable = useCallback(() => {
    if (readOnly) return;
    const scrollTop = (scrollRef.current?.scrollTop ?? 0) / zoom;
    const y = Math.max(
      150,
      Math.round(scrollTop + 150 + unifiedRef.current.tables.length * 24)
    );
    const width = Math.min(580, Math.max(260, sheetMetrics.width - 40));

    const nextTable: CanvasTableItem = {
      id: crypto.randomUUID(),
      x: 20,
      y,
      width,
      style: note.tableStyle,
      zIndex: 20,
      rows: [
        ['Kolom 1', 'Kolom 2', 'Kolom 3'],
        ['', '', ''],
        ['', '', ''],
      ],
    };

    emitDoc((prev) => ({
      ...prev,
      tables: [...prev.tables, nextTable],
      minHeight: Math.max(prev.minHeight, y + 260),
    }));
    setMode('type');
  }, [emitDoc, note.tableStyle, readOnly, sheetMetrics.width, zoom]);

  const dropTextBoxAt = useCallback(
    (x: number, y: number) => {
      if (readOnly) return;
      const boxW = Math.min(260, Math.max(150, sheetMetrics.width - x - 16));
      const clampedX = Math.max(
        12,
        Math.min(x, Math.max(12, sheetMetrics.width - boxW - 12))
      );
      const clampedY = Math.max(16, y);
      const id = crypto.randomUUID();

      const nextBox: CanvasTextBox = {
        id,
        x: Math.round(clampedX),
        y: Math.round(clampedY),
        width: Math.round(boxW),
        text: '',
        fontFamily: 'comic',
        fontSize: 19,
        color: 'auto',
        zIndex: 22,
      };

      emitDoc((prev) => ({
        ...prev,
        textBoxes: [...prev.textBoxes, nextBox],
        minHeight: Math.max(prev.minHeight, clampedY + 180),
      }));
      setFreshTextBoxId(id);
      setMode('type');
    },
    [emitDoc, readOnly, sheetMetrics.width]
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
      }),
      SmartCodeBlockExtension,
      InlineMathExtension,
      BlockMathExtension,
      FontFamilyExtension,
      Underline,
      Highlight.configure({ multicolor: true }),
      Link.configure({
        openOnClick: true,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
        alignments: ['left', 'center', 'right', 'justify'],
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ inline: false, allowBase64: true }),
      Placeholder.configure({
        placeholder:
          'Ketik bebas di sini, tempel Markdown/Gemini langsung rapi, ketik /rumus untuk persamaan, atau pilih Pena untuk mencoret...',
      }),
    ],
    content: hydratedBaseDoc,
    editorProps: {
      attributes: {
        class: 'huds-editor',
        'aria-label': 'Isi catatan',
      },
      transformPastedHTML: (html) => cleanUniversalPastedHTML(html),
      handlePaste: (view, event) => {
        const items = Array.from(event.clipboardData?.items ?? []);
        if (items.some((it) => it.type.startsWith('image/'))) {
          return true;
        }
        // Keep raw paste literal when typing inside a code block
        if (view.state.selection.$from.parent.type.name === 'codeBlock') {
          return false;
        }
        const rawHtml = event.clipboardData?.getData('text/html') ?? '';
        const plainText = event.clipboardData?.getData('text/plain') ?? '';
        if (
          plainText.trim() &&
          !htmlHasRichSemantics(rawHtml) &&
          looksLikeRawMarkdown(plainText)
        ) {
          const mdHtml = markdownToCleanHtml(plainText);
          if (mdHtml.trim()) {
            event.preventDefault();
            const container = document.createElement('div');
            container.innerHTML = mdHtml;
            const parser = ProseMirrorDOMParser.fromSchema(view.state.schema);
            const parsedDoc = parser.parse(container);
            const isSingleParagraph =
              parsedDoc.childCount === 1 &&
              parsedDoc.firstChild?.type.name === 'paragraph';
            const slice = isSingleParagraph
              ? parser.parseSlice(container)
              : new Slice(parsedDoc.content, 0, 0);
            view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const baseDoc = ed.getJSON() as ProseMirrorNode;
      emitDoc((prev) => ({ ...prev, baseDoc }));
      setWordCount(countWords(ed.getText()));

      const { selection: sel } = ed.state;
      if (!sel.empty) {
        setSlash((prev) => (prev.active ? { ...prev, active: false } : prev));
        return;
      }

      const $from = sel.$from;
      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
      const match = /(?:^|\s)\/([a-zA-Z0-9-]{0,20})$/.exec(textBefore);

      if (match && !ed.isActive('codeBlock')) {
        const tokenLen = match[1].length + 1;
        const rangeTo = sel.from;
        const rangeFrom = rangeTo - tokenLen;
        const coords = ed.view.coordsAtPos(rangeTo);
        setSlash({
          active: true,
          query: match[1],
          rangeFrom,
          rangeTo,
          position: {
            top: Math.max(64, Math.min(coords.bottom + 8, window.innerHeight - 280)),
            left: Math.min(Math.max(16, coords.left), window.innerWidth - 290),
          },
        });
      } else {
        setSlash((prev) => (prev.active ? { ...prev, active: false } : prev));
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  // Apply remote realtime Tiptap text edits from other browsers/collaborators without re-emitting
  useEffect(() => {
    if (!editor || remoteSyncVersion === 0) return;
    const incoming = hydrateMathInProseMirrorDoc(unifiedRef.current.baseDoc);
    try {
      const currentJson = JSON.stringify(editor.getJSON());
      const incomingJson = JSON.stringify(incoming);
      if (currentJson !== incomingJson) {
        editor.commands.setContent(incoming, false);
        const nextCount = countWords(editor.getText());
        requestAnimationFrame(() => setWordCount(nextCount));
      }
    } catch {
      // Ignore transient editor state mismatch
    }
  }, [editor, remoteSyncVersion]);

  useEffect(() => {
    if (!editor || note.isTrashed) return;
    if (
      !note.title.trim() &&
      !note.plainText.trim() &&
      unified.strokes.length === 0 &&
      unified.tables.length === 0 &&
      unified.textBoxes.length === 0
    ) {
      const id = requestAnimationFrame(() => editor.commands.focus('start'));
      return () => cancelAnimationFrame(id);
    }
  }, [
    editor,
    note.id,
    note.isTrashed,
    note.plainText,
    note.title,
    unified.strokes.length,
    unified.tables.length,
    unified.textBoxes.length,
  ]);

  /* ==================== INK & MULTI-SELECTION ACTIONS ==================== */

  const handleCommitStrokes = useCallback(
    (nextStrokes: SketchElement[], pushHistory = true) => {
      if (pushHistory) {
        setUndoStack((prev) => [...prev.slice(-39), unifiedRef.current.strokes]);
        setRedoStack([]);
      }
      emitDoc((prev) => ({ ...prev, strokes: nextStrokes }));
    },
    [emitDoc]
  );

  const handleUndoInk = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((r) => [...r, unifiedRef.current.strokes]);
      emitDoc((doc) => ({ ...doc, strokes: previous }));
      return stack.slice(0, -1);
    });
  }, [emitDoc]);

  const handleRedoInk = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u, unifiedRef.current.strokes]);
      emitDoc((doc) => ({ ...doc, strokes: next }));
      return stack.slice(0, -1);
    });
  }, [emitDoc]);

  const handleMoveSelectedGroup = useCallback(
    (dx: number, dy: number, commitHistory: boolean) => {
      if (commitHistory) {
        setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
        setRedoStack([]);
        return;
      }
      const strokeSet = new Set(selection.strokeIds);
      const tbSet = new Set(selection.textBoxIds);
      const imgSet = new Set(selection.imageIds);
      const tblSet = new Set(selection.tableIds);

      emitDoc((prev) => {
        let maxY = prev.minHeight;
        const nextStrokes = prev.strokes.map((s) =>
          strokeSet.has(s.id) ? translateElement(s, dx, dy) : s
        );
        const nextTextBoxes = prev.textBoxes.map((tb) => {
          if (!tbSet.has(tb.id) || tb.locked) return tb;
          const ny = Math.max(8, Math.round(tb.y + dy));
          maxY = Math.max(maxY, ny + 180);
          return { ...tb, x: Math.max(8, Math.round(tb.x + dx)), y: ny };
        });
        const nextImages = prev.images.map((img) => {
          if (!imgSet.has(img.id) || img.locked) return img;
          const ny = Math.max(8, Math.round(img.y + dy));
          maxY = Math.max(maxY, ny + img.height + 160);
          return { ...img, x: Math.max(8, Math.round(img.x + dx)), y: ny };
        });
        const nextTables = prev.tables.map((tbl) => {
          if (!tblSet.has(tbl.id) || tbl.locked) return tbl;
          const ny = Math.max(8, Math.round(tbl.y + dy));
          maxY = Math.max(maxY, ny + tbl.rows.length * 44 + 160);
          return { ...tbl, x: Math.max(8, Math.round(tbl.x + dx)), y: ny };
        });
        return {
          ...prev,
          strokes: nextStrokes,
          textBoxes: nextTextBoxes,
          images: nextImages,
          tables: nextTables,
          minHeight: maxY,
        };
      });
    },
    [emitDoc, selection]
  );

  const handleDuplicateSelection = useCallback(() => {
    const offset = 24;
    const strokeSet = new Set(selection.strokeIds);
    const tbSet = new Set(selection.textBoxIds);
    const imgSet = new Set(selection.imageIds);
    const tblSet = new Set(selection.tableIds);

    const newStrokeIds: string[] = [];
    const newTbIds: string[] = [];
    const newImgIds: string[] = [];
    const newTblIds: string[] = [];

    setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
    setRedoStack([]);

    emitDoc((prev) => {
      const clonedStrokes = prev.strokes
        .filter((s) => strokeSet.has(s.id))
        .map((s) => {
          const id = crypto.randomUUID();
          newStrokeIds.push(id);
          return { ...translateElement(s, offset, offset), id };
        });

      const clonedTbs = prev.textBoxes
        .filter((tb) => tbSet.has(tb.id))
        .map((tb) => {
          const id = crypto.randomUUID();
          newTbIds.push(id);
          return { ...tb, id, x: tb.x + offset, y: tb.y + offset };
        });

      const clonedImgs = prev.images
        .filter((img) => imgSet.has(img.id))
        .map((img) => {
          const id = crypto.randomUUID();
          newImgIds.push(id);
          return { ...img, id, x: img.x + offset, y: img.y + offset };
        });

      const clonedTbls = prev.tables
        .filter((tbl) => tblSet.has(tbl.id))
        .map((tbl) => {
          const id = crypto.randomUUID();
          newTblIds.push(id);
          return {
            ...tbl,
            id,
            x: tbl.x + offset,
            y: tbl.y + offset,
            rows: tbl.rows.map((r) => [...r]),
          };
        });

      return {
        ...prev,
        strokes: [...prev.strokes, ...clonedStrokes],
        textBoxes: [...prev.textBoxes, ...clonedTbs],
        images: [...prev.images, ...clonedImgs],
        tables: [...prev.tables, ...clonedTbls],
      };
    });

    setSelection({
      strokeIds: newStrokeIds,
      textBoxIds: newTbIds,
      imageIds: newImgIds,
      tableIds: newTblIds,
    });
    onNotify('Objek terpilih diduplikat');
  }, [emitDoc, onNotify, selection]);

  const handleDeleteSelection = useCallback(() => {
    if (countSelected(selection) === 0) return;
    const strokeSet = new Set(selection.strokeIds);
    const tbSet = new Set(selection.textBoxIds);
    const imgSet = new Set(selection.imageIds);
    const tblSet = new Set(selection.tableIds);

    setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
    setRedoStack([]);

    emitDoc((prev) => ({
      ...prev,
      strokes: prev.strokes.filter((s) => !strokeSet.has(s.id)),
      textBoxes: prev.textBoxes.filter((tb) => tb.locked || !tbSet.has(tb.id)),
      images: prev.images.filter((img) => img.locked || !imgSet.has(img.id)),
      tables: prev.tables.filter((tbl) => tbl.locked || !tblSet.has(tbl.id)),
    }));
    setSelection(EMPTY_SELECTION);
  }, [emitDoc, selection]);

  const zoomRef = useRef(zoom);
  const autoFittedKeyRef = useRef<string | null>(null);
  const userManuallyZoomedRef = useRef<boolean>(false);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  const pendingZoomAnchorRef = useRef<{
    sheetX: number;
    sheetY: number;
    clientX: number;
    clientY: number;
    nextZoom: number;
  } | null>(null);
  const zoomRafRef = useRef<number | null>(null);
  const pendingZoomTargetRef = useRef<{
    zoom: number;
    clientX?: number;
    clientY?: number;
  } | null>(null);
  const pinchRef = useRef<{
    dist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const multiTouchActiveRef = useRef(false);
  const cancelInkGestureRef = useRef<(() => void) | null>(null);
  const registerCancelInkGesture = useCallback((fn: (() => void) | null) => {
    cancelInkGestureRef.current = fn;
  }, []);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  } | null>(null);

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const el = scrollRef.current;
    const sheet = sheetRef.current;
    if (anchor && el && sheet) {
      const newSheetRect = sheet.getBoundingClientRect();
      const newPointX = newSheetRect.left + anchor.sheetX * anchor.nextZoom;
      const newPointY = newSheetRect.top + anchor.sheetY * anchor.nextZoom;
      const dx = newPointX - anchor.clientX;
      const dy = newPointY - anchor.clientY;
      el.scrollLeft = Math.max(0, el.scrollLeft + dx);
      el.scrollTop = Math.max(0, el.scrollTop + dy);
      pendingZoomAnchorRef.current = null;
    }
  }, [zoom]);

  const applyZoomAtClientPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const el = scrollRef.current;
      const sheet = sheetRef.current;
      const oldZoom = zoomRef.current;
      // Continuous un-rounded float for 60-120fps silky smooth trackpad & mobile pinch zoom!
      const nextZoom = Math.min(3.0, Math.max(0.35, nextZoomRaw));
      if (Math.abs(nextZoom - oldZoom) < 0.001) return;

      if (el && sheet) {
        const elRect = el.getBoundingClientRect();
        const sheetRect = sheet.getBoundingClientRect();
        const cx = clientX !== undefined ? clientX : elRect.left + elRect.width / 2;
        const cy = clientY !== undefined ? clientY : elRect.top + elRect.height / 2;
        pendingZoomAnchorRef.current = {
          sheetX: (cx - sheetRect.left) / oldZoom,
          sheetY: (cy - sheetRect.top) / oldZoom,
          clientX: cx,
          clientY: cy,
          nextZoom,
        };
      }
      userManuallyZoomedRef.current = Math.abs(nextZoom - 1) > 0.005;
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
    },
    []
  );

  const scheduleSmoothZoom = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      pendingZoomTargetRef.current = { zoom: nextZoomRaw, clientX, clientY };
      if (zoomRafRef.current !== null) return;
      zoomRafRef.current = requestAnimationFrame(() => {
        zoomRafRef.current = null;
        const t = pendingZoomTargetRef.current;
        pendingZoomTargetRef.current = null;
        if (t) {
          applyZoomAtClientPoint(t.zoom, t.clientX, t.clientY);
        }
      });
    },
    [applyZoomAtClientPoint]
  );

  // Smooth RAF Cursor-centered Zoom + Simultaneous 2D Touch Pinch & Pan
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    function onWheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const baseZoom = pendingZoomTargetRef.current?.zoom ?? zoomRef.current;
      const delta = Math.max(-70, Math.min(70, e.deltaY));
      const factor = Math.exp(-delta * 0.0055);
      scheduleSmoothZoom(baseZoom * factor, e.clientX, e.clientY);
    }

    function getTouchDist(touches: TouchList): number {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    }

    function onTouchStart(e: TouchEvent) {
      if (e.touches.length >= 2) {
        multiTouchActiveRef.current = true;
        cancelInkGestureRef.current?.();
        if (panDragRef.current) {
          panDragRef.current = null;
          setIsPanningDrag(false);
        }
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        pinchRef.current = {
          dist: getTouchDist(e.touches),
          startZoom: zoomRef.current,
          lastMidX: midX,
          lastMidY: midY,
        };
      }
    }

    function onTouchMove(e: TouchEvent) {
      if (e.touches.length >= 2 && el) {
        e.preventDefault();
        multiTouchActiveRef.current = true;
        cancelInkGestureRef.current?.();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        if (!pinchRef.current) {
          pinchRef.current = {
            dist: getTouchDist(e.touches),
            startZoom: zoomRef.current,
            lastMidX: midX,
            lastMidY: midY,
          };
          return;
        }
        // Simultaneous 2D pan while pinching!
        const panDx = pinchRef.current.lastMidX - midX;
        const panDy = pinchRef.current.lastMidY - midY;
        el.scrollLeft = Math.max(0, el.scrollLeft + panDx);
        el.scrollTop = Math.max(0, el.scrollTop + panDy);
        pinchRef.current.lastMidX = midX;
        pinchRef.current.lastMidY = midY;

        if (pinchRef.current.dist > 10) {
          const ratio = getTouchDist(e.touches) / pinchRef.current.dist;
          scheduleSmoothZoom(pinchRef.current.startZoom * ratio, midX, midY);
        }
      }
    }

    function onTouchEnd(e: TouchEvent) {
      if (e.touches.length < 2) {
        pinchRef.current = null;
      }
      if (e.touches.length === 0) {
        multiTouchActiveRef.current = false;
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    el.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    el.addEventListener('touchend', onTouchEnd, { capture: true });
    el.addEventListener('touchcancel', onTouchEnd, { capture: true });
    return () => {
      if (zoomRafRef.current !== null) cancelAnimationFrame(zoomRafRef.current);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart, { capture: true });
      el.removeEventListener('touchmove', onTouchMove, { capture: true });
      el.removeEventListener('touchend', onTouchEnd, { capture: true });
      el.removeEventListener('touchcancel', onTouchEnd, { capture: true });
    };
  }, [scheduleSmoothZoom]);

  // Hold Space for temporary Hand Pan (simultaneous X+Y drag panning!)
  useEffect(() => {
    function onSpaceDown(e: KeyboardEvent) {
      if (e.code !== 'Space' || e.repeat) return;
      const target = document.activeElement as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);
      if (inEditable) return;
      e.preventDefault();
      setSpaceHeld(true);
    }
    function onSpaceUp(e: KeyboardEvent) {
      if (e.code === 'Space') setSpaceHeld(false);
    }
    function onWindowBlur() {
      setSpaceHeld(false);
    }
    window.addEventListener('keydown', onSpaceDown);
    window.addEventListener('keyup', onSpaceUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onSpaceDown);
      window.removeEventListener('keyup', onSpaceUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  // Simultaneous 2D Drag Panning via Hand mode, Space+Drag, or Middle Mouse button
  function handleMainPointerDownCapture(e: React.PointerEvent<HTMLElement>) {
    const el = scrollRef.current;
    if (!el || multiTouchActiveRef.current) return;
    const wantsPan =
      e.button === 1 || (e.button === 0 && (isPanMode || spaceHeld));
    if (!wantsPan) return;

    e.preventDefault();
    e.stopPropagation();
    panDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: el.scrollLeft,
      origTop: el.scrollTop,
    };
    setIsPanningDrag(true);

    function onMove(ev: PointerEvent) {
      const p = panDragRef.current;
      const sc = scrollRef.current;
      if (!p || !sc) return;
      sc.scrollLeft = Math.max(0, p.origLeft - (ev.clientX - p.startX));
      sc.scrollTop = Math.max(0, p.origTop - (ev.clientY - p.startY));
    }
    function onUp() {
      panDragRef.current = null;
      setIsPanningDrag(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  const handleExportPdf = useCallback(() => {
    if (typeof window === 'undefined') return;
    const prevTitle = document.title;
    const cleanTitle = (note.title.trim() || 'HudsNotes').replace(/[\\/:*?"<>|]/g, '');
    document.title = `${cleanTitle} - HudsNotes`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  }, [note.title]);

  const handleResizeSelectedGroup = useCallback(
    (
      fromBox: RectBox,
      toBox: RectBox,
      snapshot: ResizeGroupSnapshot,
      commitHistory: boolean
    ) => {
      if (commitHistory) {
        if (selection.strokeIds.length > 0) {
          setUndoStack((u) => [...u.slice(-39), snapshot.strokes]);
          setRedoStack([]);
        }
        return;
      }
      const strokeSet = new Set(selection.strokeIds);
      const imageSet = new Set(selection.imageIds);
      const tableSet = new Set(selection.tableIds);
      const textBoxSet = new Set(selection.textBoxIds);

      const safeFromW = Math.max(1, fromBox.w);
      const safeFromH = Math.max(1, fromBox.h);
      const sx = toBox.w / safeFromW;
      const sy = toBox.h / safeFromH;

      emitDoc((prev) => ({
        ...prev,
        strokes:
          strokeSet.size > 0
            ? snapshot.strokes.map((s) =>
                strokeSet.has(s.id) ? scaleElementInBox(s, fromBox, toBox) : s
              )
            : prev.strokes,
        images:
          imageSet.size > 0
            ? snapshot.images.map((img) => {
                if (!imageSet.has(img.id) || img.locked) return img;
                const nx = toBox.x + (img.x - fromBox.x) * sx;
                const ny = toBox.y + (img.y - fromBox.y) * sy;
                const nw = Math.min(860, Math.max(56, Math.round(img.width * sx)));
                const nh = Math.min(1200, Math.max(44, Math.round(img.height * sy)));
                return {
                  ...img,
                  x: Math.max(8, Math.round(nx)),
                  y: Math.max(8, Math.round(ny)),
                  width: nw,
                  height: nh,
                };
              })
            : prev.images,
        tables:
          tableSet.size > 0
            ? snapshot.tables.map((tbl) => {
                if (!tableSet.has(tbl.id) || tbl.locked) return tbl;
                const nx = toBox.x + (tbl.x - fromBox.x) * sx;
                const ny = toBox.y + (tbl.y - fromBox.y) * sy;
                const nw = Math.min(840, Math.max(200, Math.round(tbl.width * sx)));
                return {
                  ...tbl,
                  x: Math.max(8, Math.round(nx)),
                  y: Math.max(8, Math.round(ny)),
                  width: nw,
                };
              })
            : prev.tables,
        textBoxes:
          textBoxSet.size > 0
            ? snapshot.textBoxes.map((tb) => {
                if (!textBoxSet.has(tb.id) || tb.locked) return tb;
                const nx = toBox.x + (tb.x - fromBox.x) * sx;
                const ny = toBox.y + (tb.y - fromBox.y) * sy;
                const nw = Math.min(720, Math.max(64, Math.round(tb.width * sx)));
                const fontFactor = Math.sqrt(Math.max(0.15, sx * sy));
                const nextFont = Math.min(
                  72,
                  Math.max(11, Math.round(tb.fontSize * fontFactor))
                );
                return {
                  ...tb,
                  x: Math.max(8, Math.round(nx)),
                  y: Math.max(8, Math.round(ny)),
                  width: nw,
                  fontSize: nextFont,
                };
              })
            : prev.textBoxes,
      }));
    },
    [
      emitDoc,
      selection.imageIds,
      selection.strokeIds,
      selection.tableIds,
      selection.textBoxIds,
    ]
  );

  const handleRotateSelectedGroup = useCallback(
    (
      center: SketchPoint,
      deltaDeg: number,
      snapshot: ResizeGroupSnapshot,
      commitHistory: boolean
    ) => {
      if (commitHistory) {
        if (selection.strokeIds.length > 0) {
          setUndoStack((u) => [...u.slice(-39), snapshot.strokes]);
          setRedoStack([]);
        }
        return;
      }
      const strokeSet = new Set(selection.strokeIds);
      const imageSet = new Set(selection.imageIds);
      const tableSet = new Set(selection.tableIds);
      const textBoxSet = new Set(selection.textBoxIds);

      emitDoc((prev) => ({
        ...prev,
        strokes:
          strokeSet.size > 0
            ? snapshot.strokes.map((s) =>
                strokeSet.has(s.id) ? rotateElementAroundCenter(s, center, deltaDeg) : s
              )
            : prev.strokes,
        images:
          imageSet.size > 0
            ? snapshot.images.map((img) => {
                if (!imageSet.has(img.id) || img.locked) return img;
                const objCenter = { x: img.x + img.width / 2, y: img.y + img.height / 2 };
                const rotatedCenter = rotatePointAround(objCenter, center, deltaDeg);
                return {
                  ...img,
                  x: Math.max(8, Math.round(rotatedCenter.x - img.width / 2)),
                  y: Math.max(8, Math.round(rotatedCenter.y - img.height / 2)),
                  rotation: normalizeAngleDeg((img.rotation ?? 0) + deltaDeg),
                };
              })
            : prev.images,
        tables:
          tableSet.size > 0
            ? snapshot.tables.map((tbl) => {
                if (!tableSet.has(tbl.id) || tbl.locked) return tbl;
                const estH = Math.max(88, tbl.rows.length * 40);
                const objCenter = { x: tbl.x + tbl.width / 2, y: tbl.y + estH / 2 };
                const rotatedCenter = rotatePointAround(objCenter, center, deltaDeg);
                return {
                  ...tbl,
                  x: Math.max(8, Math.round(rotatedCenter.x - tbl.width / 2)),
                  y: Math.max(8, Math.round(rotatedCenter.y - estH / 2)),
                  rotation: normalizeAngleDeg((tbl.rotation ?? 0) + deltaDeg),
                };
              })
            : prev.tables,
        textBoxes:
          textBoxSet.size > 0
            ? snapshot.textBoxes.map((tb) => {
                if (!textBoxSet.has(tb.id) || tb.locked) return tb;
                const estH = Math.max(36, tb.fontSize * 1.5);
                const objCenter = { x: tb.x + tb.width / 2, y: tb.y + estH / 2 };
                const rotatedCenter = rotatePointAround(objCenter, center, deltaDeg);
                return {
                  ...tb,
                  x: Math.max(8, Math.round(rotatedCenter.x - tb.width / 2)),
                  y: Math.max(8, Math.round(rotatedCenter.y - estH / 2)),
                  rotation: normalizeAngleDeg((tb.rotation ?? 0) + deltaDeg),
                };
              })
            : prev.textBoxes,
      }));
    },
    [
      emitDoc,
      selection.imageIds,
      selection.strokeIds,
      selection.tableIds,
      selection.textBoxIds,
    ]
  );

  const adjustObjectLayer = useCallback(
    (kind: 'image' | 'table' | 'textBox', id: string, direction: 'up' | 'down') => {
      emitDoc((prev) => {
        const allZs: number[] = [
          ...prev.images.map((i) => i.zIndex ?? 20),
          ...prev.tables.map((t) => t.zIndex ?? 20),
          ...prev.textBoxes.map((tb) => tb.zIndex ?? 22),
        ];
        const maxZ = allZs.length > 0 ? Math.max(...allZs) : 20;
        const aboveTextZs = allZs.filter((z) => z > 10);
        const minAboveText = aboveTextZs.length > 0 ? Math.min(...aboveTextZs) : 20;

        const computeNextZ = (curZ: number): number => {
          if (direction === 'up') {
            if (curZ < 10) return Math.min(32, Math.max(20, maxZ + 1));
            return Math.min(32, Math.max(curZ + 1, maxZ + 1));
          }
          if (curZ <= 10) return 5;
          if (curZ <= minAboveText) return 5;
          return Math.max(12, minAboveText - 1);
        };

        if (kind === 'image') {
          return {
            ...prev,
            images: prev.images.map((img) =>
              img.id === id ? { ...img, zIndex: computeNextZ(img.zIndex ?? 20) } : img
            ),
          };
        }
        if (kind === 'table') {
          return {
            ...prev,
            tables: prev.tables.map((tbl) =>
              tbl.id === id ? { ...tbl, zIndex: computeNextZ(tbl.zIndex ?? 20) } : tbl
            ),
          };
        }
        return {
          ...prev,
          textBoxes: prev.textBoxes.map((tb) =>
            tb.id === id ? { ...tb, zIndex: computeNextZ(tb.zIndex ?? 22) } : tb
          ),
        };
      });
    },
    [emitDoc]
  );

  const handleRestyleSelectedWidth = useCallback(
    (nextWidth: number) => {
      if (selection.strokeIds.length === 0) return;
      const strokeSet = new Set(selection.strokeIds);
      setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
      setRedoStack([]);
      emitDoc((prev) => ({
        ...prev,
        strokes: prev.strokes.map((s) =>
          strokeSet.has(s.id) ? { ...s, strokeWidth: nextWidth } : s
        ),
      }));
    },
    [emitDoc, selection.strokeIds]
  );

  const handleToggleSelectedFill = useCallback(() => {
    if (selection.strokeIds.length === 0) return;
    const strokeSet = new Set(selection.strokeIds);
    const nextFilled = !shapeFilled;
    setShapeFilled(nextFilled);
    setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
    setRedoStack([]);
    emitDoc((prev) => ({
      ...prev,
      strokes: prev.strokes.map((s) => {
        if (!strokeSet.has(s.id) || 'points' in s || 'text' in s) return s;
        return {
          ...s,
          fillColor: nextFilled ? s.strokeColor : undefined,
        };
      }),
    }));
  }, [emitDoc, selection.strokeIds, shapeFilled]);

  const handleRecolorSelection = useCallback(
    (color: string) => {
      if (selection.strokeIds.length === 0) return;
      const strokeSet = new Set(selection.strokeIds);
      setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
      setRedoStack([]);
      emitDoc((prev) => ({
        ...prev,
        strokes: prev.strokes.map((s) =>
          strokeSet.has(s.id)
            ? {
                ...s,
                strokeColor: color,
                ...('fillColor' in s && s.fillColor ? { fillColor: color } : {}),
              }
            : s
        ),
      }));
    },
    [emitDoc, selection.strokeIds]
  );

  const handleSelectAllObjects = useCallback(() => {
    const cur = unifiedRef.current;
    setSelection({
      strokeIds: cur.strokes.map((s) => s.id),
      textBoxIds: cur.textBoxes.filter((tb) => !tb.locked).map((tb) => tb.id),
      imageIds: cur.images.filter((i) => !i.locked).map((i) => i.id),
      tableIds: cur.tables.filter((t) => !t.locked).map((t) => t.id),
    });
  }, []);

  const handleCopySelection = useCallback(() => {
    const total = countSelected(selection);
    if (total === 0) return false;
    const cur = unifiedRef.current;
    const strokeSet = new Set(selection.strokeIds);
    const tbSet = new Set(selection.textBoxIds);
    const imgSet = new Set(selection.imageIds);
    const tblSet = new Set(selection.tableIds);

    sharedCanvasClipboard = {
      strokes: cur.strokes.filter((s) => strokeSet.has(s.id)),
      textBoxes: cur.textBoxes.filter((tb) => tbSet.has(tb.id)),
      images: cur.images.filter((i) => imgSet.has(i.id)),
      tables: cur.tables
        .filter((t) => tblSet.has(t.id))
        .map((t) => ({ ...t, rows: t.rows.map((r) => [...r]) })),
      pasteCount: 0,
    };
    onNotify(`${total} objek disalin`);
    return true;
  }, [onNotify, selection]);

  const handlePasteCanvasClipboard = useCallback(() => {
    const clip = sharedCanvasClipboard;
    if (!clip) return false;
    const count =
      clip.strokes.length +
      clip.textBoxes.length +
      clip.images.length +
      clip.tables.length;
    if (count === 0) return false;

    const nextPasteCount = clip.pasteCount + 1;
    sharedCanvasClipboard = { ...clip, pasteCount: nextPasteCount };
    const offset = 24 * nextPasteCount;
    const newStrokeIds: string[] = [];
    const newTbIds: string[] = [];
    const newImgIds: string[] = [];
    const newTblIds: string[] = [];

    setUndoStack((u) => [...u.slice(-39), unifiedRef.current.strokes]);
    setRedoStack([]);

    emitDoc((prev) => {
      const pastedStrokes = clip.strokes.map((s) => {
        const id = crypto.randomUUID();
        newStrokeIds.push(id);
        return { ...translateElement(s, offset, offset), id };
      });
      const pastedTbs = clip.textBoxes.map((tb) => {
        const id = crypto.randomUUID();
        newTbIds.push(id);
        return { ...tb, id, x: tb.x + offset, y: tb.y + offset };
      });
      const pastedImgs = clip.images.map((img) => {
        const id = crypto.randomUUID();
        newImgIds.push(id);
        return { ...img, id, x: img.x + offset, y: img.y + offset };
      });
      const pastedTbls = clip.tables.map((tbl) => {
        const id = crypto.randomUUID();
        newTblIds.push(id);
        return {
          ...tbl,
          id,
          x: tbl.x + offset,
          y: tbl.y + offset,
          rows: tbl.rows.map((r) => [...r]),
        };
      });
      return {
        ...prev,
        strokes: [...prev.strokes, ...pastedStrokes],
        textBoxes: [...prev.textBoxes, ...pastedTbs],
        images: [...prev.images, ...pastedImgs],
        tables: [...prev.tables, ...pastedTbls],
      };
    });

    setMode('select');
    setSelection({
      strokeIds: newStrokeIds,
      textBoxIds: newTbIds,
      imageIds: newImgIds,
      tableIds: newTblIds,
    });
    onNotify(`${count} objek ditempel`);
    return true;
  }, [emitDoc, onNotify]);

  // GLOBAL Ctrl+V image & canvas object paste in CAPTURE phase so Tiptap never inserts a duplicate copy
  useEffect(() => {
    if (note.isTrashed) return;
    function onGlobalPaste(e: ClipboardEvent) {
      const clipboard = e.clipboardData;
      if (!clipboard) return;
      let imageFile: File | null = null;
      for (const item of Array.from(clipboard.items ?? [])) {
        if (item.type.startsWith('image/')) {
          imageFile = item.getAsFile();
          if (imageFile) break;
        }
      }
      if (!imageFile && clipboard.files?.length) {
        imageFile =
          Array.from(clipboard.files).find((f) => f.type.startsWith('image/')) ??
          null;
      }
      if (imageFile) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        void placeFloatingImage(imageFile);
        return;
      }

      // If not typing inside a text field and internal canvas clipboard has copied objects, paste them
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable =
        activeEl?.tagName === 'INPUT' ||
        activeEl?.tagName === 'TEXTAREA' ||
        Boolean(activeEl?.isContentEditable);
      if (!inEditable && sharedCanvasClipboard) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        handlePasteCanvasClipboard();
      }
    }
    window.addEventListener('paste', onGlobalPaste, true);
    return () => window.removeEventListener('paste', onGlobalPaste, true);
  }, [handlePasteCanvasClipboard, note.isTrashed, placeFloatingImage]);

  // Pro Canvas Keyboard Shortcuts: Ctrl+C/X/V/D/A/Z/Y, Zoom Ctrl+0/+/-, Arrow Nudge, Single-key Tool Switch
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = document.activeElement as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setFolderMenuOpen(false);
        setShowShapePopover(false);
        setShowColorPopover(false);
        setShowLayoutMenu(false);
        if (countSelected(selection) > 0) {
          setSelection(EMPTY_SELECTION);
        } else if (mode !== 'type') {
          setMode('type');
        }
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Zoom keyboard shortcuts work globally
      if (mod && key === '0') {
        e.preventDefault();
        applyZoomAtClientPoint(1);
        return;
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        applyZoomAtClientPoint(zoomRef.current + 0.15);
        return;
      }
      if (mod && e.key === '-') {
        e.preventDefault();
        applyZoomAtClientPoint(zoomRef.current - 0.15);
        return;
      }

      if (inEditable) return;

      const hasSel = countSelected(selection) > 0;

      // Delete selected objects
      if ((e.key === 'Delete' || e.key === 'Backspace') && hasSel) {
        e.preventDefault();
        handleDeleteSelection();
        return;
      }

      // Ctrl+C Copy selected objects
      if (mod && key === 'c' && hasSel) {
        e.preventDefault();
        handleCopySelection();
        return;
      }

      // Ctrl+X Cut selected objects
      if (mod && key === 'x' && hasSel) {
        e.preventDefault();
        if (handleCopySelection()) {
          handleDeleteSelection();
        }
        return;
      }

      // Ctrl+D Duplicate selected objects
      if (mod && key === 'd' && hasSel) {
        e.preventDefault();
        handleDuplicateSelection();
        return;
      }

      // Ctrl+A Select all canvas objects in Select mode
      if (mod && key === 'a' && mode === 'select') {
        e.preventDefault();
        handleSelectAllObjects();
        return;
      }

      // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y Undo & Redo ink/shapes
      if (mod && key === 'z' && (isInkTool(mode) || hasSel)) {
        e.preventDefault();
        if (e.shiftKey) handleRedoInk();
        else handleUndoInk();
        return;
      }
      if (mod && key === 'y' && (isInkTool(mode) || hasSel)) {
        e.preventDefault();
        handleRedoInk();
        return;
      }

      // Arrow-key precision nudge for selected objects
      if (
        hasSel &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 12 : 2;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        handleMoveSelectedGroup(dx, dy, false);
        handleMoveSelectedGroup(0, 0, true);
        return;
      }

      // Single-key quick tool switch (no modifier held)
      if (!mod && !e.altKey) {
        if (key === 'v') {
          setMode('select');
        } else if (key === 't') {
          setMode('type');
          setSelection(EMPTY_SELECTION);
        } else if (key === 'p') {
          setMode('freehand');
        } else if (key === 'h') {
          setMode('highlighter');
        } else if (key === 'e') {
          setMode('eraser');
        } else if (key === 'r') {
          setLastShape('rect');
          setMode('rect');
        } else if (key === 'o') {
          setLastShape('ellipse');
          setMode('ellipse');
        } else if (key === 'a') {
          setLastShape('arrow');
          setMode('arrow');
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    applyZoomAtClientPoint,
    handleCopySelection,
    handleDeleteSelection,
    handleDuplicateSelection,
    handleMoveSelectedGroup,
    handleRedoInk,
    handleSelectAllObjects,
    handleUndoInk,
    mode,
    selection,
  ]);

  // Close header menus on outside click
  useEffect(() => {
    if (!moreMenuOpen && !folderMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
        setPaperPickerOpen(false);
      }
      if (folderMenuRef.current && !folderMenuRef.current.contains(e.target as Node)) {
        setFolderMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [folderMenuOpen, moreMenuOpen]);

  function selectPaperStyle(next: SketchPaperStyle) {
    emitDoc((prev) => ({ ...prev, paper: next }));
  }

  function cycleStabilizer() {
    const order: StabilizerLevel[] = ['off', 'soft', 'strong'];
    setStabilizer(order[(order.indexOf(stabilizer) + 1) % order.length]);
  }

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
        case 'math':
          editor.chain().focus().insertInlineMath('').run();
          break;
        case 'table':
          insertFloatingTable();
          break;
        case 'sketch':
          setMode('freehand');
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
    [editor, insertFloatingTable, slash.rangeFrom, slash.rangeTo]
  );

  function handleSheetClick(e: React.MouseEvent<HTMLDivElement>) {
    if (note.isTrashed) return;
    setShowColorPopover(false);
    setShowShapePopover(false);
    setShowLayoutMenu(false);
    if (mode === 'textbox' && sheetRef.current) {
      const rect = sheetRef.current.getBoundingClientRect();
      dropTextBoxAt((e.clientX - rect.left) / zoom, (e.clientY - rect.top) / zoom);
      return;
    }
    if (mode === 'type' && e.target === e.currentTarget && editor) {
      editor.chain().focus('end').run();
    }
  }

  function handleSheetDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    if (note.isTrashed || mode !== 'type' || !sheetRef.current) return;
    if (e.target === e.currentTarget) {
      const rect = sheetRef.current.getBoundingClientRect();
      dropTextBoxAt((e.clientX - rect.left) / zoom, (e.clientY - rect.top) / zoom);
    }
  }

  const activeFolder = folders.find((f) => f.id === note.folderId) ?? null;
  const flatFolderOptions = useMemo(() => buildFlatFolderTree(folders), [folders]);
  const paperLabel =
    unified.paper === 'dots'
      ? 'Titik'
      : unified.paper === 'lines'
        ? 'Garis'
        : unified.paper === 'grid'
          ? 'Kotak'
          : 'Polos';

  const paperStyle: React.CSSProperties =
    unified.paper === 'dots'
      ? {
          backgroundImage:
            'radial-gradient(circle, var(--border-subtle) 1.25px, transparent 1.25px)',
          backgroundSize: '22px 22px',
        }
      : unified.paper === 'lines'
        ? {
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent, transparent 27px, var(--border-subtle) 27px, var(--border-subtle) 28px)',
          }
        : unified.paper === 'grid'
          ? {
              backgroundImage:
                'linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }
          : {};

  const isMobileViewport = workspaceSize.width < 680;

  const contentMaxX = useMemo(() => {
    let maxX = 0;
    for (const s of unified.strokes) {
      const b = getElementBounds(s);
      if (b.x + b.w > maxX) maxX = b.x + b.w;
    }
    for (const img of unified.images) {
      if (img.x + img.width > maxX) maxX = img.x + img.width;
    }
    for (const tbl of unified.tables) {
      if (tbl.x + tbl.width > maxX) maxX = tbl.x + tbl.width;
    }
    for (const tb of unified.textBoxes) {
      if (tb.x + tb.width > maxX) maxX = tb.x + tb.width;
    }
    return maxX;
  }, [unified.images, unified.strokes, unified.tables, unified.textBoxes]);

  const hasVisualCanvasItems =
    unified.strokes.length > 0 ||
    unified.images.length > 0 ||
    unified.tables.length > 0 ||
    unified.textBoxes.length > 0;

  // 1:1 PC = Phone = Split-Screen Canonical Page Width!
  // Any note containing visual canvas objects (images, tables, textBoxes, strokes)
  // locks to the exact same canonical width (900px) and identical inner padding across
  // PC, tablet, split-screen, and phone, auto-fitting smoothly to narrower viewports
  // so text wrapping and floating image coordinates NEVER drift or overlap!
  const CANONICAL_PAGE_WIDTH = 900;
  const canonicalCanvasWidth = Math.max(CANONICAL_PAGE_WIDTH, Math.ceil(contentMaxX + 48));
  const useCanonicalCanvas = hasVisualCanvasItems;
  const isWideMobileCanvas =
    useCanonicalCanvas && workspaceSize.width > 0 && workspaceSize.width - 16 < canonicalCanvasWidth;
  const effectiveSheetWidth = useCanonicalCanvas
    ? canonicalCanvasWidth
    : Math.max(sheetMetrics.width, Math.ceil(contentMaxX + 36));

  const mobileFitZoom = isWideMobileCanvas
    ? Math.max(0.35, Math.min(1, (workspaceSize.width - 16) / canonicalCanvasWidth))
    : 1;

  useEffect(() => {
    userManuallyZoomedRef.current = false;
    autoFittedKeyRef.current = null;
  }, [note.id]);

  useEffect(() => {
    if (!isWideMobileCanvas) {
      if (autoFittedKeyRef.current !== null && !userManuallyZoomedRef.current) {
        autoFittedKeyRef.current = null;
        const id = requestAnimationFrame(() => {
          zoomRef.current = 1;
          setZoom(1);
        });
        return () => cancelAnimationFrame(id);
      }
      return;
    }
    if (workspaceSize.width < 260 || userManuallyZoomedRef.current) return;
    const fitKey = `${note.id}:${workspaceSize.width}:${canonicalCanvasWidth}`;
    if (autoFittedKeyRef.current === fitKey) return;
    autoFittedKeyRef.current = fitKey;
    const fit = Math.max(
      0.35,
      Math.min(1, (workspaceSize.width - 16) / canonicalCanvasWidth)
    );
    const id = requestAnimationFrame(() => {
      zoomRef.current = fit;
      setZoom(fit);
    });
    return () => cancelAnimationFrame(id);
  }, [canonicalCanvasWidth, isWideMobileCanvas, note.id, workspaceSize.width]);

  const activeInkTool = isInkTool(mode) ? mode : null;
  const itemsInteractive = mode === 'type' && !readOnly && !isPanMode && !spaceHeld;
  const resolvedCurrentColor = resolveInkColor(strokeColor, theme);

  const isToolbarPinned =
    toolbarLayout.pinned && toolbarLayout.dock !== 'floating' && !toolbarDrag.active;
  const isToolbarVertical = toolbarLayout.orientation === 'vertical';
  const estToolbarW = isToolbarVertical
    ? 54
    : Math.min(560, Math.max(240, workspaceSize.width - 16));
  const estToolbarH = isToolbarVertical
    ? Math.min(500, Math.max(240, workspaceSize.height - 16))
    : 54;
  const floatingToolbarPos = clampFloatingPosition(
    toolbarLayout.x,
    toolbarLayout.y,
    estToolbarW,
    estToolbarH,
    workspaceSize.width,
    workspaceSize.height
  );

  const hasPopoverOpen = showLayoutMenu || showColorPopover || showShapePopover;
  const hasSecondaryStrip = Boolean(
    activeInkTool || (mode === 'type' && showFormatBar && editor)
  );

  const popoverNodes = hasPopoverOpen ? (
    <>
      {showLayoutMenu && (
        <ToolbarLayoutMenu
          layout={toolbarLayout}
          workspaceAreaRef={workspaceAreaRef}
          onUpdate={updateToolbarLayout}
          onClose={() => setShowLayoutMenu(false)}
        />
      )}
      {showColorPopover && (
        <ColorPalettePopover
          selectedColor={strokeColor}
          onSelectColor={(c) => {
            setStrokeColor(c);
            if (mode === 'select' && selection.strokeIds.length > 0) {
              handleRecolorSelection(c);
            }
          }}
          onClose={() => setShowColorPopover(false)}
        />
      )}
      {showShapePopover && (
        <ShapePickerPopover
          activeShape={lastShape}
          shapeFilled={shapeFilled}
          onSelectShape={(shape) => {
            setLastShape(shape);
            setMode(shape);
          }}
          onToggleFill={() => setShapeFilled((prev) => !prev)}
          onClose={() => setShowShapePopover(false)}
        />
      )}
    </>
  ) : null;

  const secondaryDividerClass = isToolbarVertical
    ? 'w-6 h-px bg-[var(--border-subtle)] shrink-0 my-0.5'
    : 'h-4 w-px bg-[var(--border-subtle)] shrink-0';

  const secondaryStripNode = hasSecondaryStrip ? (
    <>
      {activeInkTool && (
        <div
          role="toolbar"
          aria-label="Pengaturan alat aktif"
          aria-orientation={isToolbarVertical ? 'vertical' : 'horizontal'}
          className={`pointer-events-auto no-scrollbar bg-[var(--bg-elevated)] flex items-center ${
            isToolbarVertical
              ? isToolbarPinned
                ? 'flex-col h-full w-[48px] overflow-y-auto py-2 px-1 gap-1.5 justify-start sm:justify-center'
                : 'flex-col max-h-full w-[48px] overflow-y-auto rounded-[14px] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] py-2 px-1 gap-1.5'
              : isToolbarPinned
                ? 'flex-row w-full max-w-full overflow-x-auto px-2.5 py-1.5 gap-2 justify-start sm:justify-center'
                : 'flex-row max-w-full overflow-x-auto rounded-[13px] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] px-2.5 py-1.5 gap-2'
          }`}
        >
          {mode === 'freehand' && (
            <>
              <div
                className={`flex items-center gap-0.5 ${isToolbarVertical ? 'flex-col w-full' : ''}`}
                role="group"
                aria-label="Jenis pena"
              >
                {PEN_PRESETS.map((p) => {
                  const PresetIcon =
                    p.id === 'pen'
                      ? PenIcon
                      : p.id === 'marker'
                        ? MarkerTipIcon
                        : PencilTipIcon;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-label={p.label}
                      aria-pressed={penPreset === p.id}
                      data-tip={`Jenis ujung: ${p.label}`}
                      onClick={() => setPenPreset(p.id)}
                      className={`inline-flex items-center justify-center rounded-[8px] transition-colors shrink-0 ${
                        isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                      } ${
                        penPreset === p.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <PresetIcon size={15} />
                    </button>
                  );
                })}
              </div>
              <span aria-hidden="true" className={secondaryDividerClass} />
            </>
          )}

          {(mode === 'freehand' || mode === 'highlighter') && (
            <>
              <button
                type="button"
                onClick={cycleStabilizer}
                aria-label={`Stabilizer ${STABILIZER_LABELS[stabilizer]}`}
                data-tip={`Stabilizer: ${STABILIZER_LABELS[stabilizer]} (klik ubah · Shift = garis lurus)`}
                className={`inline-flex items-center justify-center rounded-[8px] border transition-colors shrink-0 ${
                  isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                } ${
                  stabilizer !== 'off'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <StabilizerIcon level={stabilizer} size={15} />
              </button>
              <span aria-hidden="true" className={secondaryDividerClass} />
            </>
          )}

          {mode === 'eraser' && (
            <>
              <div
                className={`flex items-center gap-0.5 ${isToolbarVertical ? 'flex-col w-full' : ''}`}
                role="group"
                aria-label="Mode penghapus"
              >
                <button
                  type="button"
                  aria-label="Hapus sebagian coretan"
                  aria-pressed={eraserMode === 'partial'}
                  data-tip="Penghapus Sebagian (potong area coretan)"
                  onClick={() => setEraserMode('partial')}
                  className={`inline-flex items-center justify-center rounded-[8px] transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                  } ${
                    eraserMode === 'partial'
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <EraserPartialIcon size={15} />
                </button>
                <button
                  type="button"
                  aria-label="Hapus seluruh goresan"
                  aria-pressed={eraserMode === 'stroke'}
                  data-tip="Penghapus Seluruh (hapus satu goresan penuh)"
                  onClick={() => setEraserMode('stroke')}
                  className={`inline-flex items-center justify-center rounded-[8px] transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                  } ${
                    eraserMode === 'stroke'
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <EraserWholeIcon size={15} />
                </button>
              </div>
              <span aria-hidden="true" className={secondaryDividerClass} />
              <label
                className={`inline-flex items-center shrink-0 ${
                  isToolbarVertical ? 'flex-col gap-1.5 py-0.5' : 'gap-2'
                }`}
                data-tip={`Ukuran penghapus: ${eraserRadius}px`}
              >
                <span
                  aria-hidden="true"
                  className="rounded-full border border-[var(--danger)] bg-[var(--danger)]/20 shrink-0"
                  style={{
                    width: `${Math.min(18, Math.max(7, Math.round(eraserRadius / 2.6)))}px`,
                    height: `${Math.min(18, Math.max(7, Math.round(eraserRadius / 2.6)))}px`,
                  }}
                />
                <input
                  type="range"
                  min={6}
                  max={60}
                  step={2}
                  value={eraserRadius}
                  aria-label="Ukuran penghapus"
                  onChange={(e) => setEraserRadius(Number(e.target.value))}
                  style={
                    isToolbarVertical
                      ? { writingMode: 'vertical-lr', direction: 'rtl' }
                      : undefined
                  }
                  className={
                    isToolbarVertical
                      ? 'h-20 w-4 accent-[var(--accent)] cursor-pointer'
                      : 'w-24 sm:w-28 h-1.5 accent-[var(--accent)]'
                  }
                />
                <span
                  className={`font-medium text-[var(--text-secondary)] tabular-nums ${
                    isToolbarVertical ? 'text-[10px] text-center' : 'text-[11px] w-8'
                  }`}
                >
                  {eraserRadius}px
                </span>
              </label>
              <span aria-hidden="true" className={secondaryDividerClass} />
            </>
          )}

          {mode === 'select' && (
            <>
              <div
                className={`flex items-center gap-0.5 ${isToolbarVertical ? 'flex-col w-full' : ''}`}
                role="group"
                aria-label="Mode seleksi"
              >
                <button
                  type="button"
                  aria-label="Seleksi Lasso bebas"
                  aria-pressed={selectMode === 'lasso'}
                  data-tip="Seleksi Lasso bebas"
                  onClick={() => setSelectMode('lasso')}
                  className={`inline-flex items-center justify-center rounded-[8px] transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                  } ${
                    selectMode === 'lasso'
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LassoIcon size={15} />
                </button>
                <button
                  type="button"
                  aria-label="Seleksi Kotak"
                  aria-pressed={selectMode === 'box'}
                  data-tip="Seleksi Kotak (Marquee)"
                  onClick={() => setSelectMode('box')}
                  className={`inline-flex items-center justify-center rounded-[8px] transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                  } ${
                    selectMode === 'box'
                      ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <MarqueeBoxIcon size={15} />
                </button>
              </div>
              <button
                type="button"
                onClick={handleSelectAllObjects}
                aria-label="Pilih semua"
                data-tip="Pilih semua objek di halaman (Ctrl+A)"
                className={`inline-flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 ${
                  isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                }`}
              >
                <SelectAllIcon size={15} />
              </button>
              <span aria-hidden="true" className={secondaryDividerClass} />
            </>
          )}

          {mode !== 'eraser' && (
            <>
              <div
                className={`flex items-center gap-1 ${isToolbarVertical ? 'flex-col' : ''}`}
                role="group"
                aria-label="Warna cepat"
              >
                {QUICK_INK_COLORS.map((swatch) => {
                  const active = strokeColor === swatch.id;
                  const hex = theme === 'dark' ? swatch.dark : swatch.light;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      aria-label={swatch.label}
                      aria-pressed={active}
                      data-tip={`Warna: ${swatch.label}`}
                      onClick={() => {
                        setStrokeColor(swatch.id);
                        if (mode === 'select' && selection.strokeIds.length > 0) {
                          handleRecolorSelection(swatch.id);
                        }
                      }}
                      className={`w-6 h-6 rounded-full inline-flex items-center justify-center transition-transform shrink-0 ${
                        active
                          ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-elevated)] scale-110'
                          : 'hover:scale-105'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-label="Buka 24 warna dan warna kustom"
                  aria-expanded={showColorPopover}
                  data-tip="Palet 24 warna & warna kustom"
                  onClick={() => {
                    setShowShapePopover(false);
                    setShowLayoutMenu(false);
                    setShowColorPopover((prev) => !prev);
                  }}
                  className={`rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold border transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-7 h-7 p-0' : 'h-7 px-2'
                  } ${
                    showColorPopover
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-control)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/15"
                    style={{ backgroundColor: resolvedCurrentColor }}
                  />
                  {!isToolbarVertical && <PlusIcon size={11} />}
                </button>
              </div>
              <span aria-hidden="true" className={secondaryDividerClass} />
            </>
          )}

          {mode !== 'eraser' &&
            (mode !== 'select' || selection.strokeIds.length > 0) && (
              <>
                <label
                  className={`inline-flex items-center shrink-0 ${
                    isToolbarVertical ? 'flex-col gap-1.5 py-0.5' : 'gap-2'
                  }`}
                  data-tip={`Ketebalan goresan: ${strokeWidth}px`}
                >
                  <span
                    aria-hidden="true"
                    className="rounded-full shrink-0 border border-black/15"
                    style={{
                      width: `${Math.min(18, Math.max(4, Math.round(strokeWidth + 2)))}px`,
                      height: `${Math.min(18, Math.max(4, Math.round(strokeWidth + 2)))}px`,
                      backgroundColor: resolvedCurrentColor,
                    }}
                  />
                  <input
                    type="range"
                    min={1}
                    max={24}
                    step={0.5}
                    value={strokeWidth}
                    aria-label="Ketebalan tinta"
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setStrokeWidth(val);
                      if (mode === 'select' && selection.strokeIds.length > 0) {
                        handleRestyleSelectedWidth(val);
                      }
                    }}
                    style={
                      isToolbarVertical
                        ? { writingMode: 'vertical-lr', direction: 'rtl' }
                        : undefined
                    }
                    className={
                      isToolbarVertical
                        ? 'h-20 w-4 accent-[var(--accent)] cursor-pointer'
                        : 'w-24 sm:w-28 h-1.5 accent-[var(--accent)]'
                    }
                  />
                  <span
                    className={`font-medium text-[var(--text-secondary)] tabular-nums ${
                      isToolbarVertical ? 'text-[10px] text-center' : 'text-[11px] w-8'
                    }`}
                  >
                    {strokeWidth}px
                  </span>
                </label>

                {mode === 'select' && selection.strokeIds.length > 0 && (
                  <>
                    <span aria-hidden="true" className={secondaryDividerClass} />
                    <button
                      type="button"
                      onClick={handleToggleSelectedFill}
                      aria-label={shapeFilled ? 'Ubah isi bentuk ke polos' : 'Isi warna bentuk'}
                      aria-pressed={shapeFilled}
                      data-tip={`Isi bentuk: ${shapeFilled ? 'Berwarna (klik jadi Polos)' : 'Polos (klik jadi Berwarna)'}`}
                      className={`inline-flex items-center justify-center rounded-[8px] border transition-colors shrink-0 ${
                        isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                      } ${
                        shapeFilled
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <ShapeFillIcon filled={shapeFilled} size={15} />
                    </button>
                  </>
                )}

                {(isShapeTool(mode) ||
                  (mode === 'select' && selection.strokeIds.length > 0)) && (
                  <>
                    <span aria-hidden="true" className={secondaryDividerClass} />
                    <button
                      type="button"
                      onClick={() =>
                        emitDoc((prev) => ({
                          ...prev,
                          renderStyle: prev.renderStyle === 'sketch' ? 'clean' : 'sketch',
                        }))
                      }
                      aria-label={`Gaya gambar: ${unified.renderStyle === 'sketch' ? 'Sketsa' : 'Rapi'}`}
                      data-tip={`Gaya garis: ${unified.renderStyle === 'sketch' ? 'Sketsa tangan (klik jadi Rapi)' : 'Rapi geometris (klik jadi Sketsa)'}`}
                      className={`inline-flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 ${
                        isToolbarVertical ? 'w-9 h-8' : 'w-8 h-7'
                      }`}
                    >
                      <RenderStyleIcon sketch={unified.renderStyle === 'sketch'} size={15} />
                    </button>
                  </>
                )}

                <span aria-hidden="true" className={secondaryDividerClass} />
              </>
            )}

          <button
            type="button"
            onClick={handleUndoInk}
            disabled={undoStack.length === 0}
            aria-label="Urungkan coretan"
            data-tip="Urungkan coretan (Ctrl+Z)"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 shrink-0"
          >
            <UndoIcon size={15} />
          </button>
          <button
            type="button"
            onClick={handleRedoInk}
            disabled={redoStack.length === 0}
            aria-label="Ulangi coretan"
            data-tip="Ulangi coretan (Ctrl+Shift+Z)"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 shrink-0"
          >
            <RedoIcon size={15} />
          </button>
        </div>
      )}

      {mode === 'type' && showFormatBar && editor && (
        <div
          role="toolbar"
          aria-label="Format teks"
          aria-orientation={isToolbarVertical ? 'vertical' : 'horizontal'}
          className={`pointer-events-auto no-scrollbar bg-[var(--bg-elevated)] flex items-center ${
            isToolbarVertical
              ? isToolbarPinned
                ? 'flex-col h-full w-[48px] overflow-y-auto py-2 px-1 gap-1 justify-start sm:justify-center'
                : 'flex-col max-h-full w-[48px] overflow-y-auto rounded-[14px] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] py-2 px-1 gap-1'
              : isToolbarPinned
                ? 'flex-row w-full max-w-full overflow-x-auto px-2.5 py-1.5 gap-1 justify-start sm:justify-center'
                : 'flex-row max-w-full overflow-x-auto rounded-[13px] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] px-2.5 py-1.5 gap-1'
          }`}
        >
          {/* Font Selector for Normal Typing Mode */}
          <div
            className={`flex items-center gap-0.5 shrink-0 ${isToolbarVertical ? 'flex-col w-full' : ''}`}
            role="group"
            aria-label="Pilih jenis font"
          >
            {NOTE_FONT_OPTIONS.map((font) => {
              const currentAttr = editor.getAttributes('fontFamilyMark')?.fontFamily as
                | string
                | undefined;
              const isSelected =
                font.id === 'sans'
                  ? !currentAttr || currentAttr === font.cssValue
                  : currentAttr === font.cssValue;
              return (
                <button
                  key={font.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (font.id === 'sans') {
                      editor.chain().focus().unsetFontFamily().run();
                    } else {
                      editor.chain().focus().setFontFamily(font.cssValue).run();
                    }
                  }}
                  style={{ fontFamily: font.cssValue }}
                  data-tip={`Gaya huruf: ${font.label}`}
                  className={`rounded-[7px] font-medium transition-colors shrink-0 ${
                    isToolbarVertical ? 'w-9 h-7 text-[11px] px-0' : 'h-7 px-2 text-xs'
                  } ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isToolbarVertical ? (font.id === 'mono' ? '</>' : 'Aa') : font.label}
                </button>
              );
            })}
          </div>

          <span aria-hidden="true" className={secondaryDividerClass} />

          {/* Multi-Color Text Stabilo (Highlighter) for Normal Typing Mode */}
          <div
            className={`flex items-center gap-1 shrink-0 ${isToolbarVertical ? 'flex-col' : ''}`}
            role="group"
            aria-label="Stabilo warna teks"
          >
            {TEXT_HIGHLIGHT_SWATCHES.map((swatch) => {
              const isActive = editor.isActive('highlight', { color: swatch.color });
              return (
                <button
                  key={swatch.color}
                  type="button"
                  aria-label={swatch.label}
                  aria-pressed={isActive}
                  data-tip={swatch.label}
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .toggleHighlight({ color: swatch.color })
                      .run()
                  }
                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center transition-transform shrink-0 ${
                    isActive
                      ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-elevated)] scale-110'
                      : 'hover:scale-105'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: swatch.color }}
                  />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => editor.chain().focus().unsetHighlight().run()}
              aria-label="Hapus stabilo teks"
              data-tip="Hapus stabilo pada teks terpilih"
              className={`inline-flex items-center justify-center rounded-[7px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0 ${
                isToolbarVertical ? 'w-8 h-7' : 'h-6 px-1.5 text-[11px] gap-1'
              }`}
            >
              <ClearHighlightIcon size={14} />
              {!isToolbarVertical && <span>Polos</span>}
            </button>
          </div>

          <span aria-hidden="true" className={secondaryDividerClass} />

          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            aria-label="Tebal"
            aria-pressed={editor.isActive('bold')}
            data-tip="Tebal (Ctrl+B)"
            className={`min-w-[30px] h-7 px-2 rounded-[7px] text-xs font-bold shrink-0 ${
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
            data-tip="Miring (Ctrl+I)"
            className={`min-w-[30px] h-7 px-2 rounded-[7px] text-xs italic font-serif shrink-0 ${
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
            data-tip="Garis bawah (Ctrl+U)"
            className={`min-w-[30px] h-7 px-2 rounded-[7px] text-xs underline shrink-0 ${
              editor.isActive('underline')
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            U
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            aria-label="Judul bagian"
            aria-pressed={editor.isActive('heading', { level: 2 })}
            data-tip="Judul bagian (H2)"
            className={`min-w-[30px] h-7 px-2 rounded-[7px] text-xs font-bold shrink-0 ${
              editor.isActive('heading', { level: 2 })
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            H2
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            aria-label="Daftar poin"
            aria-pressed={editor.isActive('bulletList')}
            data-tip="Daftar poin"
            className={`w-7 h-7 inline-flex items-center justify-center rounded-[7px] shrink-0 ${
              editor.isActive('bulletList')
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <BulletListIcon size={15} />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            aria-label="Checklist tugas"
            aria-pressed={editor.isActive('taskList')}
            data-tip="Checklist tugas"
            className={`w-7 h-7 inline-flex items-center justify-center rounded-[7px] shrink-0 ${
              editor.isActive('taskList')
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <ChecklistIcon size={15} />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            aria-label="Blok kode"
            aria-pressed={editor.isActive('codeBlock')}
            data-tip="Blok kode"
            className={`w-7 h-7 inline-flex items-center justify-center rounded-[7px] shrink-0 ${
              editor.isActive('codeBlock')
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <CodeIcon size={15} />
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().insertInlineMath('').run()}
            aria-label="Sisipkan rumus matematika"
            data-tip="Sisipkan rumus LaTeX / simbol (atau ketik $rumus$)"
            className="w-7 h-7 inline-flex items-center justify-center rounded-[7px] text-[var(--accent)] hover:bg-[var(--accent-soft)] shrink-0"
          >
            <MathSigmaIcon size={15} />
          </button>

          <span aria-hidden="true" className={secondaryDividerClass} />

          {/* Paragraph Alignment: Left, Center, Right, Justify */}
          <div
            className={`flex items-center gap-0.5 shrink-0 ${isToolbarVertical ? 'flex-col w-full' : ''}`}
            role="group"
            aria-label="Perataan paragraf"
          >
            {(
              [
                {
                  id: 'left',
                  label: 'Rata kiri',
                  tip: 'Rata kiri (Ctrl+Shift+L)',
                  Icon: AlignLeftIcon,
                },
                {
                  id: 'center',
                  label: 'Rata tengah',
                  tip: 'Rata tengah (Ctrl+Shift+E)',
                  Icon: AlignCenterIcon,
                },
                {
                  id: 'right',
                  label: 'Rata kanan',
                  tip: 'Rata kanan (Ctrl+Shift+R)',
                  Icon: AlignRightIcon,
                },
                {
                  id: 'justify',
                  label: 'Rata kanan kiri',
                  tip: 'Rata kanan kiri (Ctrl+Shift+J)',
                  Icon: AlignJustifyIcon,
                },
              ] as const
            ).map(({ id, label, tip, Icon }) => {
              const active = editor.isActive({ textAlign: id });
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => editor.chain().focus().setTextAlign(id).run()}
                  aria-label={label}
                  aria-pressed={active}
                  data-tip={tip}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-[7px] shrink-0 transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={14} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  ) : null;

  const toolbarDividerClass = isToolbarVertical
    ? 'my-0.5 w-5 h-px bg-[var(--border-subtle)] shrink-0'
    : 'mx-0.5 h-5 w-px bg-[var(--border-subtle)] shrink-0';

  const pinnedEdgeClass = isToolbarPinned
    ? toolbarLayout.dock === 'top'
      ? 'w-full no-scrollbar bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)] px-3 py-1.5 flex flex-row items-center justify-start sm:justify-center gap-0.5 overflow-x-auto shrink-0'
      : toolbarLayout.dock === 'bottom'
        ? 'w-full no-scrollbar bg-[var(--bg-elevated)] border-t border-[var(--border-subtle)] px-3 py-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] flex flex-row items-center justify-start sm:justify-center gap-0.5 overflow-x-auto shrink-0'
        : toolbarLayout.dock === 'left'
          ? 'h-full no-scrollbar bg-[var(--bg-elevated)] border-r border-[var(--border-subtle)] px-1.5 py-2 flex flex-col items-center justify-start sm:justify-center gap-0.5 overflow-y-auto shrink-0'
          : 'h-full no-scrollbar bg-[var(--bg-elevated)] border-l border-[var(--border-subtle)] px-1.5 py-2 flex flex-col items-center justify-start sm:justify-center gap-0.5 overflow-y-auto shrink-0'
    : `floating-chrome no-scrollbar pointer-events-auto rounded-[16px] flex items-center gap-0.5 ${
        isToolbarVertical
          ? 'flex-col max-h-full overflow-y-auto px-1.5 py-2'
          : 'flex-row max-w-full overflow-x-auto px-2 py-1.5'
      }`;

  const mainToolbarNode = (
    <div
      ref={mainBarRef}
      role="toolbar"
      aria-label="Alat utama catatan dan coretan"
      aria-orientation={isToolbarVertical ? 'vertical' : 'horizontal'}
      className={pinnedEdgeClass}
    >
      <ToolbarDragHandle
        isVertical={isToolbarVertical}
        isMenuOpen={showLayoutMenu}
        workspaceAreaRef={workspaceAreaRef}
        mainBarRef={mainBarRef}
        layout={toolbarLayout}
        onUpdateLayout={updateToolbarLayout}
        onToggleMenu={() => {
          setShowColorPopover(false);
          setShowShapePopover(false);
          setShowLayoutMenu((prev) => !prev);
        }}
        onDragStateChange={setToolbarDrag}
      />

      <span aria-hidden="true" className={toolbarDividerClass} />

      {/* 1. Selector (top/first before Pen & Eraser) */}
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'select' ? 'type' : 'select');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
        }}
        aria-pressed={mode === 'select'}
        aria-label="Pilih dan geser banyak objek"
        data-tip="Pemilih & Ubah Ukuran Objek (V)"
        className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors ${
          mode === 'select'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <CursorIcon size={16} />
      </button>

      {/* 2. Pen */}
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'freehand' ? 'type' : 'freehand');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
        }}
        aria-pressed={mode === 'freehand'}
        aria-label="Pena coret bebas"
        data-tip="Pena, Spidol & Pensil + Stabilizer (P)"
        className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors ${
          mode === 'freehand'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <PenIcon size={17} />
      </button>

      {/* 3. Eraser */}
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'eraser' ? 'type' : 'eraser');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
        }}
        aria-pressed={mode === 'eraser'}
        aria-label="Penghapus coretan"
        data-tip="Penghapus Sebagian & Seluruh (E)"
        className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors ${
          mode === 'eraser'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <EraserIcon size={17} />
      </button>

      {/* 4. Highlighter */}
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'highlighter' ? 'type' : 'highlighter');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
        }}
        aria-pressed={mode === 'highlighter'}
        aria-label="Stabilo"
        data-tip="Stabilo coret di atas teks (H)"
        className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors ${
          mode === 'highlighter'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <HighlighterIcon size={17} />
      </button>

      {/* 5. Excalidraw Shapes */}
      <button
        type="button"
        onClick={() => {
          setShowColorPopover(false);
          setShowLayoutMenu(false);
          if (isShapeTool(mode)) {
            setShowShapePopover((prev) => !prev);
          } else {
            setMode(lastShape);
            setShowShapePopover(true);
          }
        }}
        aria-pressed={isShapeTool(mode)}
        aria-label="Bentuk dan panah Excalidraw"
        data-tip="12 Bentuk & Panah Excalidraw (R, O, A)"
        className={`w-[38px] h-[38px] inline-flex items-center justify-center rounded-[10px] shrink-0 transition-colors ${
          isShapeTool(mode)
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <ShapesIcon size={17} />
      </button>

      <span aria-hidden="true" className={toolbarDividerClass} />

      {/* 6. Normal Typing Mode */}
      <button
        type="button"
        onClick={() => {
          setMode('type');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
          setSelection(EMPTY_SELECTION);
        }}
        aria-pressed={mode === 'type'}
        aria-label="Mode ketik dan geser objek"
        data-tip="Mode Ketik & edit normal (T / Esc)"
        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-[10px] text-xs font-semibold shrink-0 transition-colors ${
          isToolbarVertical ? 'w-[38px] px-0' : 'px-3'
        } ${
          mode === 'type'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        {isToolbarVertical ? (
          <TypeCursorIcon size={16} />
        ) : (
          <span>Ketik</span>
        )}
      </button>

      {/* 7. Freeform Anywhere Text Box */}
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'textbox' ? 'type' : 'textbox');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
        }}
        aria-pressed={mode === 'textbox'}
        aria-label="Taruh teks bebas di mana saja"
        data-tip="Teks Bebas di mana saja di kanvas"
        className={`inline-flex items-center justify-center gap-1 min-h-[38px] rounded-[10px] text-xs font-medium shrink-0 transition-colors ${
          isToolbarVertical ? 'w-[38px] px-0' : 'px-2.5'
        } ${
          mode === 'textbox'
            ? 'bg-[var(--accent)] text-[var(--text-on-accent)] font-semibold'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <TextToolIcon size={16} />
        {!isToolbarVertical && <span className="hidden sm:inline">Teks bebas</span>}
      </button>

      <span aria-hidden="true" className={toolbarDividerClass} />

      {/* 8. Table, Image, Text Formatting (Aa) */}
      <button
        type="button"
        onClick={insertFloatingTable}
        aria-label="Sisipkan tabel Comic Sans"
        data-tip="Sisipkan Tabel Comic Sans bebas geser"
        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-[10px] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 transition-colors ${
          isToolbarVertical ? 'w-[38px] px-0' : 'px-2.5'
        }`}
      >
        <TableIcon size={16} className="text-[var(--accent)]" />
        {!isToolbarVertical && <span className="hidden sm:inline">Tabel</span>}
      </button>

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        aria-label="Sisipkan gambar"
        data-tip="Sisipkan Gambar (atau paste Ctrl+V)"
        className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-[10px] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 transition-colors ${
          isToolbarVertical ? 'w-[38px] px-0' : 'px-2.5'
        }`}
      >
        <ImageIcon size={16} className="text-[var(--accent)]" />
        {!isToolbarVertical && <span className="hidden sm:inline">Gambar</span>}
      </button>

      <button
        type="button"
        onClick={() => {
          setMode('type');
          setShowShapePopover(false);
          setShowColorPopover(false);
          setShowLayoutMenu(false);
          setShowFormatBar((prev) => !prev);
        }}
        aria-pressed={mode === 'type' && showFormatBar}
        aria-label="Opsi format teks"
        data-tip="Format Teks, Font & Stabilo (Aa)"
        className={`min-w-[38px] h-[38px] px-2 rounded-[10px] text-xs font-semibold shrink-0 transition-colors ${
          mode === 'type' && showFormatBar
            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        Aa
      </button>
    </div>
  );

  return (
    <div
      className={`flex-1 min-w-0 min-h-0 flex flex-col h-full bg-[var(--bg-canvas)] relative ${
        note.tableStyle === 'comic' ? 'table-style-comic' : 'table-style-clean'
      }`}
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
        if (file && sheetRef.current) {
          e.preventDefault();
          const rect = sheetRef.current.getBoundingClientRect();
          void placeFloatingImage(file, {
            x: (e.clientX - rect.left) / zoom,
            y: (e.clientY - rect.top) / zoom,
          });
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        aria-label="Unggah gambar ke catatan"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void placeFloatingImage(file);
          e.target.value = '';
        }}
      />

      {/* Quiet Responsive Top Bar (container-aware: zero overlap on mobile, tablet, or desktop) */}
      <div data-print-hide="true" className="@container relative z-[60] shrink-0">
        <header className="flex items-center justify-between gap-2 px-2.5 sm:px-4 h-13 border-b border-[var(--border-subtle)]/70 bg-[var(--bg-canvas)]">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {!isSharedView && !hideSidebarToggle && (
              <>
                <button
                  ref={mobileMenuTriggerRef}
                  type="button"
                  onClick={onOpenMobileSidebar}
                  aria-label="Buka daftar catatan"
                  title="Buka daftar catatan"
                  className="md:hidden inline-flex items-center justify-center gap-1.5 min-w-[40px] h-10 px-2 @[460px]:px-2.5 rounded-[10px] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
                >
                  <SidebarIcon size={18} />
                  <span className="hidden @[460px]:inline">Catatan</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleDesktopSidebar}
                  aria-expanded={isSidebarOpen}
                  aria-label={isSidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
                  title="Sembunyikan / tampilkan sidebar (Ctrl+\)"
                  className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <SidebarIcon size={17} />
                </button>
              </>
            )}

            {!isSharedView && !note.isTrashed && (
              <div ref={folderMenuRef} className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => setFolderMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={folderMenuOpen}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-2 @[520px]:px-2.5 rounded-[8px] text-xs font-medium bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors max-w-[116px] @[420px]:max-w-[144px] @[560px]:max-w-[168px]"
                >
                  <FolderIcon size={13} className="shrink-0 text-[var(--accent)]" />
                  <span className="truncate">
                    {activeFolder ? activeFolder.name : 'Tanpa folder'}
                  </span>
                </button>

                {folderMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Pilih folder catatan"
                    className="absolute left-0 mt-1.5 z-[60] w-52 max-w-[calc(100vw-24px)] max-h-[60dvh] overflow-y-auto rounded-[13px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-1.5 space-y-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setFolderMenuOpen(false);
                        onMoveFolder(null);
                      }}
                      className={`w-full min-h-[38px] px-2.5 rounded-[8px] text-left text-xs font-medium flex items-center justify-between hover:bg-[var(--bg-hover)] ${
                        note.folderId === null
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      <span>Tanpa folder</span>
                    </button>
                    {flatFolderOptions.map(({ folder, depth }) => (
                      <button
                        key={folder.id}
                        type="button"
                        role="menuitem"
                        style={{ paddingLeft: `${10 + Math.min(depth, 4) * 14}px` }}
                        onClick={() => {
                          setFolderMenuOpen(false);
                          onMoveFolder(folder.id);
                        }}
                        className={`w-full min-h-[38px] pr-2.5 rounded-[8px] text-left text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-hover)] ${
                          note.folderId === folder.id
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {depth > 0 && (
                          <span aria-hidden="true" className="text-[var(--text-secondary)]">
                            └
                          </span>
                        )}
                        <FolderIcon size={13} className="shrink-0" />
                        <span className="truncate">{folder.name}</span>
                      </button>
                    ))}
                    {folders.length === 0 && (
                      <p className="px-2.5 py-2 text-xs text-[var(--text-secondary)]">
                        Buat folder dulu dari sidebar kiri.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] pl-0.5 min-w-0 truncate">
              {saveStatus === 'saving' ? (
                <span className="truncate text-[11px] @[520px]:text-xs">Simpan...</span>
              ) : saveStatus === 'error' ? (
                <span className="inline-flex items-center gap-1 text-[var(--danger)] font-medium shrink-0">
                  <span>Gagal</span>
                  <button
                    type="button"
                    onClick={onRetrySave}
                    className="underline font-semibold"
                  >
                    Ulangi
                  </button>
                </span>
              ) : isUploadingImage ? (
                <span className="truncate text-[11px] @[520px]:text-xs">Unggah...</span>
              ) : (
                <span className="hidden @[740px]:inline shrink-0">Tersimpan</span>
              )}

              {/* Live Realtime Presence Indicator (compact dot on narrow screens, full badge on wide) */}
              {realtimeStatus === 'live' && (
                <>
                  <span
                    title={
                      collaborators.length > 1
                        ? `Live · ${collaborators.length} aktif: ${collaborators.map((c) => c.name).join(', ')}`
                        : 'Sinkronisasi realtime aktif'
                    }
                    className="inline-flex @[820px]:hidden items-center justify-center w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                  />
                  <span
                    title={
                      collaborators.length > 1
                        ? `Aktif sekarang: ${collaborators.map((c) => c.name).join(', ')}`
                        : 'Sinkronisasi realtime aktif di semua browser'
                    }
                    className="hidden @[820px]:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>
                      {collaborators.length > 1
                        ? `Live · ${collaborators.length} aktif`
                        : 'Live'}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Compact Mobile-Friendly Zoom + 2D Hand Pan Control */}
            <div
              aria-label="Zoom dan geser kanvas"
              className="inline-flex items-center rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] overflow-hidden"
            >
              <button
                type="button"
                aria-pressed={isPanMode}
                aria-label="Mode geser kanvas 2 arah"
                data-tip="Geser kanvas 2 arah (atau 2 jari di HP / tahan Space + seret)"
                onClick={() => setIsPanMode((prev) => !prev)}
                className={`inline-flex items-center justify-center w-9 h-9 @[600px]:w-8 @[600px]:h-8 transition-colors border-r border-[var(--border-subtle)] ${
                  isPanMode || spaceHeld
                    ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <HandPanIcon size={14} />
              </button>
              <button
                type="button"
                aria-label="Perkecil kanvas"
                data-tip="Perkecil kanvas"
                onClick={() => applyZoomAtClientPoint(zoom - 0.15)}
                className="hidden @[560px]:inline-flex items-center justify-center w-7 h-8 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                -
              </button>
              <button
                type="button"
                aria-label="Reset zoom ke 100%"
                onClick={() => {
                  if (isWideMobileCanvas && Math.abs(zoom - mobileFitZoom) > 0.04) {
                    applyZoomAtClientPoint(mobileFitZoom);
                    userManuallyZoomedRef.current = false;
                  } else {
                    applyZoomAtClientPoint(1);
                    userManuallyZoomedRef.current = isWideMobileCanvas;
                  }
                }}
                data-tip={
                  isWideMobileCanvas
                    ? 'Klik untuk ganti Pas Layar / 100% · Cubit 2 jari untuk zoom & geser'
                    : 'Cubit 2 jari untuk zoom & geser · Klik reset 100% (Ctrl+0)'
                }
                className="px-2 @[600px]:px-1.5 h-9 @[600px]:h-8 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Perbesar kanvas"
                data-tip="Perbesar kanvas"
                onClick={() => applyZoomAtClientPoint(zoom + 0.15)}
                className="hidden @[560px]:inline-flex items-center justify-center w-7 h-8 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                +
              </button>
            </div>

            {/* Export PDF Button */}
            <button
              type="button"
              onClick={handleExportPdf}
              aria-label="Ekspor catatan ke PDF"
              data-tip="Simpan atau cetak catatan sebagai PDF vektor tajam"
              className="hidden @[600px]:inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-[8px] text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <PdfIcon size={14} className="text-[var(--accent)]" />
              <span>PDF</span>
            </button>

            {/* Share & Multiplayer Button */}
            {!isSharedView && !note.isTrashed && onOpenShare && (
              <button
                type="button"
                onClick={onOpenShare}
                aria-label="Bagikan catatan atau aktifkan multiplayer"
                data-tip="Bagikan tautan & kolaborasi realtime"
                className={`hidden @[500px]:inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-[8px] text-xs font-semibold transition-colors ${
                  note.sharePermission !== 'private'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/40'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)]'
                }`}
              >
                <ShareIcon size={13} />
                <span>
                  {note.sharePermission === 'edit'
                    ? 'Multiplayer'
                    : note.sharePermission === 'view'
                      ? 'Dibagikan'
                      : 'Bagikan'}
                </span>
              </button>
            )}

            {!isSharedView && !note.isTrashed && (
              <>
                <button
                  type="button"
                  onClick={onTogglePin}
                  aria-pressed={note.isPinned}
                  aria-label={note.isPinned ? 'Lepas sematan' : 'Sematkan catatan'}
                  data-tip={note.isPinned ? 'Lepas sematan' : 'Sematkan catatan'}
                  className={`hidden @[700px]:inline-flex w-9 h-9 items-center justify-center rounded-[9px] transition-colors ${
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
                  data-tip={isFocusMode ? 'Keluar mode fokus' : 'Mode fokus'}
                  className={`hidden @[760px]:inline-flex w-9 h-9 items-center justify-center rounded-[9px] transition-colors ${
                    isFocusMode
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FocusIcon size={17} />
                </button>
              </>
            )}

            {/* Overflow Menu (holds Paper Style visual preview picker + secondary controls) */}
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen((prev) => {
                    if (prev) setPaperPickerOpen(false);
                    return !prev;
                  });
                }}
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                aria-label="Opsi catatan lainnya"
                data-tip="Opsi catatan, gaya kertas & ekspor"
                className="relative w-10 h-10 @[600px]:w-9 @[600px]:h-9 inline-flex items-center justify-center rounded-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <MoreIcon size={18} />
                {!isSharedView && !note.isTrashed && note.sharePermission !== 'private' && (
                  <span
                    aria-hidden="true"
                    className="@[500px]:hidden absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menu opsi catatan"
                  className="absolute right-0 mt-1.5 z-[60] w-60 max-w-[calc(100vw-20px)] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] p-1.5 space-y-0.5"
                >
                  {/* Compact Zoom Controls for narrow screens */}
                  <div className="@[560px]:hidden flex items-center justify-between gap-1 px-2 py-1.5 mb-0.5 rounded-[9px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">Zoom</span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Perkecil kanvas"
                        onClick={() => applyZoomAtClientPoint(zoom - 0.15)}
                        className="w-8 h-8 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm font-semibold text-[var(--text-primary)]"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyZoomAtClientPoint(
                            isWideMobileCanvas && Math.abs(zoom - mobileFitZoom) > 0.04
                              ? mobileFitZoom
                              : 1
                          )
                        }
                        className="min-w-[54px] h-8 px-2 rounded-[7px] text-xs font-semibold tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        {isWideMobileCanvas && Math.abs(zoom - mobileFitZoom) > 0.04
                          ? 'Pas'
                          : `${Math.round(zoom * 100)}%`}
                      </button>
                      <button
                        type="button"
                        aria-label="Perbesar kanvas"
                        onClick={() => applyZoomAtClientPoint(zoom + 0.15)}
                        className="w-8 h-8 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm font-semibold text-[var(--text-primary)]"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Mobile / Narrow-Container Promoted Header Actions */}
                  {!isSharedView && !note.isTrashed && onOpenShare && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenShare();
                      }}
                      className={`@[500px]:hidden w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm font-medium flex items-center gap-2.5 hover:bg-[var(--bg-hover)] ${
                        note.sharePermission !== 'private'
                          ? 'text-[var(--accent)] bg-[var(--accent-soft)]/60'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      <ShareIcon size={15} className="text-[var(--accent)] shrink-0" />
                      <span>
                        {note.sharePermission === 'edit'
                          ? 'Multiplayer (Aktif)'
                          : note.sharePermission === 'view'
                            ? 'Tautan Dibagikan'
                            : 'Bagikan & Multiplayer'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleExportPdf();
                    }}
                    className="@[600px]:hidden w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  >
                    <PdfIcon size={15} className="text-[var(--accent)] shrink-0" />
                    <span>Ekspor PDF</span>
                  </button>

                  {!readOnly && (
                    <div className="space-y-1">
                      <button
                        type="button"
                        role="menuitem"
                        aria-expanded={paperPickerOpen}
                        onClick={() => setPaperPickerOpen((prev) => !prev)}
                        className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                      >
                        <span className="font-medium">Paper style</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-[6px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent)]">
                            {paperLabel}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`text-[10px] text-[var(--text-secondary)] transition-transform ${
                              paperPickerOpen ? 'rotate-180' : ''
                            }`}
                          >
                            ▾
                          </span>
                        </span>
                      </button>

                      {paperPickerOpen && (
                        <div
                          role="group"
                          aria-label="Pilih pratinjau gaya kertas"
                          className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[11px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]"
                        >
                          {(
                            [
                              {
                                id: 'blank',
                                label: 'Polos',
                                previewStyle: {},
                              },
                              {
                                id: 'dots',
                                label: 'Titik',
                                previewStyle: {
                                  backgroundImage:
                                    'radial-gradient(circle, var(--border-control) 1px, transparent 1px)',
                                  backgroundSize: '9px 9px',
                                },
                              },
                              {
                                id: 'lines',
                                label: 'Garis',
                                previewStyle: {
                                  backgroundImage:
                                    'repeating-linear-gradient(to bottom, transparent, transparent 8px, var(--border-subtle) 8px, var(--border-subtle) 9px)',
                                },
                              },
                              {
                                id: 'grid',
                                label: 'Kotak',
                                previewStyle: {
                                  backgroundImage:
                                    'linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)',
                                  backgroundSize: '10px 10px',
                                },
                              },
                            ] as const
                          ).map((opt) => {
                            const active = unified.paper === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => selectPaperStyle(opt.id)}
                                className={`group rounded-[9px] p-1.5 text-left transition-all border ${
                                  active
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-1 ring-[var(--accent)]/30'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-control)]'
                                }`}
                              >
                                <div
                                  style={opt.previewStyle}
                                  className="w-full h-11 rounded-[6px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/80 mb-1.5"
                                />
                                <span
                                  className={`block text-[11px] font-semibold text-center ${
                                    active
                                      ? 'text-[var(--accent)]'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {opt.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {!isSharedView && !note.isTrashed && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setPaperPickerOpen(false);
                          onTogglePin();
                        }}
                        className="@[700px]:hidden w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                      >
                        <PinIcon
                          size={15}
                          filled={note.isPinned}
                          className={note.isPinned ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}
                        />
                        <span>{note.isPinned ? 'Lepas sematan' : 'Sematkan catatan'}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setPaperPickerOpen(false);
                          onToggleFocusMode();
                        }}
                        className="@[760px]:hidden w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                      >
                        <FocusIcon
                          size={15}
                          className={isFocusMode ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}
                        />
                        <span>{isFocusMode ? 'Keluar mode fokus' : 'Mode fokus'}</span>
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-[var(--border-subtle)]" />

                  {!note.isTrashed && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onToggleTableStyle();
                        }}
                        className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                      >
                        <TableIcon size={15} className="text-[var(--accent)]" />
                        <span>
                          Tabel default: {note.tableStyle === 'comic' ? 'Comic Sans' : 'Rapi'}
                        </span>
                      </button>

                      {!isSharedView && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onDuplicateNote();
                          }}
                          className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                        >
                          <CopyIcon size={15} className="text-[var(--text-secondary)]" />
                          <span>Duplikat catatan</span>
                        </button>
                      )}

                      {!readOnly && unified.strokes.length > 0 && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            handleCommitStrokes([], true);
                            onNotify('Semua coretan dibersihkan (bisa Undo)');
                          }}
                          className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                        >
                          <EraserIcon size={15} />
                          <span>Bersihkan semua coretan</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onCopyPlainText();
                    }}
                    className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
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
                    className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
                  >
                    <DownloadIcon size={15} className="text-[var(--text-secondary)]" />
                    <span>Unduh Markdown (.md)</span>
                  </button>

                  {!isSharedView && (
                    <>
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
                            className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--bg-hover)] text-[var(--text-primary)]"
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
                            className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--danger-soft)] text-[var(--danger)]"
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
                          className="w-full min-h-[40px] px-3 rounded-[9px] text-left text-sm flex items-center gap-2.5 hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                        >
                          <TrashIcon size={15} />
                          <span>Pindah ke Sampah</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* Trashed Banner */}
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
              Lepas gambar di sini untuk ditempel bebas di halaman
            </p>
          </div>
        </div>
      )}

      {/* WORKSPACE AREA (Non-Overlapping Fixed Bars + Breathing-Room Floating Bars + Smooth 2D Pan/Zoom) */}
      <div
        ref={workspaceAreaRef}
        data-print-expand="true"
        className="flex-1 min-h-0 relative flex flex-col overflow-hidden"
      >
        {/* Fixed TOP Toolbar + IN-FLOW Secondary Strip (never covers content!) */}
        {!readOnly && isToolbarPinned && toolbarLayout.dock === 'top' && (
          <div data-print-hide="true" className="shrink-0 flex flex-col">
            {mainToolbarNode}
            {hasSecondaryStrip && (
              <div className="w-full border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex justify-center">
                {secondaryStripNode}
              </div>
            )}
          </div>
        )}

        <div
          data-print-expand="true"
          className="flex-1 min-h-0 relative flex flex-row overflow-hidden"
        >
          {/* Fixed LEFT Toolbar (+ matching IN-FLOW Vertical Secondary Rail!) */}
          {!readOnly && isToolbarPinned && toolbarLayout.dock === 'left' && (
            <div data-print-hide="true" className="shrink-0 h-full flex flex-row">
              {mainToolbarNode}
              {hasSecondaryStrip && (
                <div className="h-full border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                  {secondaryStripNode}
                </div>
              )}
            </div>
          )}

          {/* Canvas Scroll Wrapper */}
          <div
            data-print-expand="true"
            className="flex-1 min-w-0 min-h-0 relative flex flex-col overflow-hidden"
          >
            {/* ONE UNIFIED SCROLLABLE SAMSUNG-NOTES SHEET */}
            <main
              ref={scrollRef}
              id="main-content"
              tabIndex={-1}
              onPointerDownCapture={handleMainPointerDownCapture}
              className={`flex-1 min-h-0 overflow-auto ${
                isPanningDrag
                  ? 'cursor-grabbing select-none'
                  : isPanMode || spaceHeld
                    ? 'cursor-grab select-none'
                    : ''
              } ${
                !isToolbarPinned && toolbarLayout.dock === 'top'
                  ? hasSecondaryStrip
                    ? 'pt-28 pb-24 px-2 sm:px-6 lg:px-10'
                    : 'pt-20 pb-24 px-2 sm:px-6 lg:px-10'
                  : !isToolbarPinned && toolbarLayout.dock === 'left'
                    ? hasSecondaryStrip
                      ? 'pt-3 sm:pt-5 pb-32 pl-2 sm:pl-32 pr-2 sm:pr-6 lg:pr-10'
                      : 'pt-3 sm:pt-5 pb-32 pl-2 sm:pl-16 pr-2 sm:pr-6 lg:pr-10'
                    : !isToolbarPinned && toolbarLayout.dock === 'right'
                      ? hasSecondaryStrip
                        ? 'pt-3 sm:pt-5 pb-32 pl-2 sm:pl-6 lg:pl-10 pr-2 sm:pr-32'
                        : 'pt-3 sm:pt-5 pb-32 pl-2 sm:pl-6 lg:pl-10 pr-2 sm:pr-16'
                      : 'px-2 sm:px-6 lg:px-10 pt-3 sm:pt-5 pb-40'
              }`}
              style={{
                ...(zoom > 1.02 || isPanMode || spaceHeld
                  ? {
                      paddingLeft: isMobileViewport ? '24px' : '14vw',
                      paddingRight: isMobileViewport ? '24px' : '14vw',
                      paddingBottom: '34vh',
                    }
                  : {}),
                ...(isPanMode ? { touchAction: 'none' } : {}),
              }}
            >
              <div
                data-print-expand="true"
                style={{
                  width:
                    useCanonicalCanvas || zoom !== 1
                      ? `${Math.round(effectiveSheetWidth * zoom)}px`
                      : undefined,
                  maxWidth: useCanonicalCanvas || zoom > 1 ? 'none' : undefined,
                  minHeight: `${Math.round(sheetMetrics.height * zoom)}px`,
                }}
                className="mx-auto w-full max-w-[920px]"
              >
                <div
                  ref={sheetRef}
                  data-print-sheet="true"
                  style={{
                    minHeight: `${unified.minHeight}px`,
                    width:
                      useCanonicalCanvas || zoom !== 1
                        ? `${effectiveSheetWidth}px`
                        : undefined,
                    transform: zoom !== 1 ? `scale(${zoom})` : undefined,
                    transformOrigin: '0 0',
                    willChange: zoom !== 1 ? 'transform' : undefined,
                    ...paperStyle,
                  }}
                  onClick={handleSheetClick}
                  onDoubleClick={handleSheetDoubleClick}
                  onPointerMove={(e) => {
                    if (!onCursorMove || !sheetRef.current) return;
                    const rect = sheetRef.current.getBoundingClientRect();
                    const scale = zoom > 0 ? zoom : 1;
                    onCursorMove((e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale);
                  }}
                  className={`relative w-full rounded-[18px] pt-6 pb-28 ${
                    useCanonicalCanvas ? 'px-10' : 'px-4 sm:px-8 lg:px-10'
                  } ${
                    isPanMode || spaceHeld
                      ? 'cursor-grab'
                      : mode === 'textbox'
                        ? 'cursor-crosshair'
                        : 'cursor-text'
                  }`}
                >
            <h1 className="sr-only">{note.title.trim() || 'Catatan baru'}</h1>
            <label htmlFor={`note-title-input-${note.id}`} className="sr-only">
              Judul catatan
            </label>
            <input
              id={`note-title-input-${note.id}`}
              type="text"
              readOnly={!itemsInteractive}
              value={note.title}
              onChange={(e) => onTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && editor) {
                  e.preventDefault();
                  editor.chain().focus('start').run();
                }
              }}
              placeholder="Judul catatan (opsional)"
              className={`relative z-10 w-full bg-transparent border-0 p-0 font-bold tracking-[-0.025em] leading-tight text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/55 focus:outline-none ${
                useCanonicalCanvas
                  ? 'text-[30px]'
                  : 'text-[clamp(1.55rem,1.3rem+0.9vw,2.1rem)]'
              }`}
            />

            <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 mb-5 text-xs text-[var(--text-secondary)]">
              <span>Diubah {formatUpdatedDate(note.updatedAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{wordCount} kata</span>
              {unified.strokes.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{unified.strokes.length} coretan</span>
                </>
              )}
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

            {/* Flowing Base Rich-Text Layer */}
            <div
              className={`relative z-10 ${
                itemsInteractive ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
            >
              <EditorContent editor={editor} />
            </div>

            {/* Floating Draggable & 8-Handle Resizable Images */}
            {unified.images.map((img) => (
              <FloatingImageItem
                key={img.id}
                item={img}
                isInteractive={itemsInteractive}
                zoom={zoom}
                onChange={(next) =>
                  emitDoc((prev) => ({
                    ...prev,
                    images: prev.images.map((i) => (i.id === next.id ? next : i)),
                    minHeight: Math.max(prev.minHeight, next.y + next.height + 160),
                  }))
                }
                onBringForward={(id) => adjustObjectLayer('image', id, 'up')}
                onSendBackward={(id) => adjustObjectLayer('image', id, 'down')}
                onDuplicate={(srcImg) =>
                  emitDoc((prev) => ({
                    ...prev,
                    images: [
                      ...prev.images,
                      {
                        ...srcImg,
                        id: crypto.randomUUID(),
                        x: srcImg.x + 24,
                        y: srcImg.y + 24,
                      },
                    ],
                    minHeight: Math.max(prev.minHeight, srcImg.y + srcImg.height + 200),
                  }))
                }
                onDelete={(id) =>
                  emitDoc((prev) => ({
                    ...prev,
                    images: prev.images.filter((i) => i.id !== id),
                  }))
                }
              />
            ))}

            {/* Floating Draggable Comic Sans Tables (Click-only controls!) */}
            {unified.tables.map((tbl) => (
              <FloatingTableItem
                key={tbl.id}
                item={tbl}
                isInteractive={itemsInteractive}
                zoom={zoom}
                onChange={(next) =>
                  emitDoc((prev) => ({
                    ...prev,
                    tables: prev.tables.map((t) => (t.id === next.id ? next : t)),
                    minHeight: Math.max(
                      prev.minHeight,
                      next.y + next.rows.length * 44 + 160
                    ),
                  }))
                }
                onBringForward={(id) => adjustObjectLayer('table', id, 'up')}
                onSendBackward={(id) => adjustObjectLayer('table', id, 'down')}
                onDuplicate={(srcTbl) =>
                  emitDoc((prev) => ({
                    ...prev,
                    tables: [
                      ...prev.tables,
                      {
                        ...srcTbl,
                        id: crypto.randomUUID(),
                        x: srcTbl.x + 24,
                        y: srcTbl.y + 24,
                        rows: srcTbl.rows.map((r) => [...r]),
                      },
                    ],
                    minHeight: Math.max(
                      prev.minHeight,
                      srcTbl.y + srcTbl.rows.length * 44 + 200
                    ),
                  }))
                }
                onDelete={(id) =>
                  emitDoc((prev) => ({
                    ...prev,
                    tables: prev.tables.filter((t) => t.id !== id),
                  }))
                }
              />
            ))}

            {/* Freeform Anywhere Text Boxes */}
            {unified.textBoxes.map((tb) => (
              <FloatingTextBox
                key={tb.id}
                item={tb}
                isInteractive={itemsInteractive}
                zoom={zoom}
                autoFocus={freshTextBoxId === tb.id}
                onChange={(next) =>
                  emitDoc((prev) => ({
                    ...prev,
                    textBoxes: prev.textBoxes.map((t) => (t.id === next.id ? next : t)),
                    minHeight: Math.max(prev.minHeight, next.y + 180),
                  }))
                }
                onBringForward={(id) => adjustObjectLayer('textBox', id, 'up')}
                onSendBackward={(id) => adjustObjectLayer('textBox', id, 'down')}
                onDelete={(id) => {
                  if (freshTextBoxId === id) setFreshTextBoxId(null);
                  emitDoc((prev) => ({
                    ...prev,
                    textBoxes: prev.textBoxes.filter((t) => t.id !== id),
                  }));
                }}
              />
            ))}

            {/* Full-Page Ink, Excalidraw Shapes, Dual Eraser & Multi-Select Lasso Overlay */}
            <InkOverlayCanvas
              width={effectiveSheetWidth}
              height={sheetMetrics.height}
              zoom={zoom}
              strokes={unified.strokes}
              remoteLiveStrokes={remoteLiveStrokes}
              textBoxes={unified.textBoxes}
              images={unified.images}
              tables={unified.tables}
              renderStyle={unified.renderStyle}
              activeTool={readOnly || isPanMode || spaceHeld ? null : activeInkTool}
              penPreset={penPreset}
              stabilizer={stabilizer}
              eraserMode={eraserMode}
              eraserRadius={eraserRadius}
              selectMode={selectMode}
              strokeColor={strokeColor}
              strokeWidth={strokeWidth}
              shapeFilled={shapeFilled}
              selection={selection}
              onSelectionChange={setSelection}
              onCommitStrokes={handleCommitStrokes}
              onMoveSelectedGroup={handleMoveSelectedGroup}
              onResizeSelectedGroup={handleResizeSelectedGroup}
              onRotateSelectedGroup={handleRotateSelectedGroup}
              onDuplicateSelection={handleDuplicateSelection}
              onDeleteSelection={handleDeleteSelection}
              onRecolorSelection={handleRecolorSelection}
              onLiveStroke={onLiveStroke}
              isMultiTouchRef={multiTouchActiveRef}
              registerCancelGesture={registerCancelInkGesture}
              onExpandHeight={(neededY) =>
                emitDoc((prev) => ({
                  ...prev,
                  minHeight: Math.max(prev.minHeight, Math.ceil(neededY)),
                }))
              }
            />

            {/* Live Multiplayer Collaborator Cursors */}
            {remoteCursors.map((cur) => (
              <div
                key={cur.clientId}
                data-print-hide="true"
                aria-hidden="true"
                style={{
                  transform: `translate3d(${cur.x}px, ${cur.y}px, 0)`,
                }}
                className="pointer-events-none absolute left-0 top-0 z-[45] flex items-start gap-0.5 transition-transform duration-75 ease-linear"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill={cur.color}>
                  <path d="M5 3l14 8-6.5 1.8L10 19 5 3Z" />
                </svg>
                <span
                  style={{ backgroundColor: cur.color }}
                  className="px-1.5 py-0.5 rounded-full text-white text-[10px] font-semibold shadow-xs whitespace-nowrap"
                >
                  {cur.name}
                </span>
              </div>
            ))}
                </div>
              </div>
            </main>

            {/* Popover-only overlay when Toolbar is FIXED (secondary strip is already IN-FLOW!) */}
            {!readOnly && isToolbarPinned && hasPopoverOpen && (
              <div
                data-print-hide="true"
                className={`pointer-events-none absolute z-[50] flex flex-col gap-2 px-3 ${
                  toolbarLayout.dock === 'top'
                    ? 'top-3 inset-x-0 items-center'
                    : toolbarLayout.dock === 'bottom'
                      ? 'bottom-3 inset-x-0 items-center'
                      : toolbarLayout.dock === 'left'
                        ? 'top-3 left-0 max-w-full items-start'
                        : 'top-3 right-0 max-w-full items-end'
                }`}
              >
                {popoverNodes}
              </div>
            )}
          </div>

          {/* Fixed RIGHT Toolbar (+ matching IN-FLOW Vertical Secondary Rail!) */}
          {!readOnly && isToolbarPinned && toolbarLayout.dock === 'right' && (
            <div data-print-hide="true" className="shrink-0 h-full flex flex-row">
              {hasSecondaryStrip && (
                <div className="h-full border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                  {secondaryStripNode}
                </div>
              )}
              {mainToolbarNode}
            </div>
          )}
        </div>

        {/* Fixed BOTTOM Toolbar + IN-FLOW Secondary Strip (never covers content!) */}
        {!readOnly && isToolbarPinned && toolbarLayout.dock === 'bottom' && (
          <div data-print-hide="true" className="shrink-0 flex flex-col">
            {hasSecondaryStrip && (
              <div className="w-full border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex justify-center">
                {secondaryStripNode}
              </div>
            )}
            {mainToolbarNode}
          </div>
        )}

        {/* Magnetic Edge Snap Indicator while Dragging */}
        <ToolbarSnapPreview snapEdge={toolbarDrag.snapEdge} />

        {/* Live Dragging Preview */}
        {!readOnly && toolbarDrag.active && (
          <div
            data-print-hide="true"
            style={{ left: `${toolbarDrag.x}px`, top: `${toolbarDrag.y}px` }}
            className="pointer-events-none absolute z-[55] max-w-[calc(100%-16px)] max-h-[calc(100%-16px)] opacity-95"
          >
            {mainToolbarNode}
          </div>
        )}

        {/* FLOATING TOOLBAR MODES (Docked Bottom/Top/Left/Right OR Free-Floating anywhere!) */}
        {!readOnly && !isToolbarPinned && !toolbarDrag.active && (
          <>
            {toolbarLayout.dock === 'bottom' && (
              <div className="pointer-events-none absolute bottom-3 inset-x-0 z-[50] flex flex-col items-center gap-2 px-3 pb-[env(safe-area-inset-bottom)]">
                {popoverNodes}
                {secondaryStripNode}
                {mainToolbarNode}
              </div>
            )}

            {toolbarLayout.dock === 'top' && (
              <div className="pointer-events-none absolute top-3 inset-x-0 z-[50] flex flex-col items-center gap-2 px-3">
                {mainToolbarNode}
                {secondaryStripNode}
                {popoverNodes}
              </div>
            )}

            {toolbarLayout.dock === 'left' && (
              <div className="pointer-events-none absolute left-3 inset-y-3 z-[50] flex flex-row items-center gap-2 max-w-[calc(100%-24px)]">
                {mainToolbarNode}
                {hasSecondaryStrip && secondaryStripNode}
                {hasPopoverOpen && (
                  <div className="flex flex-col items-start gap-2">
                    {popoverNodes}
                  </div>
                )}
              </div>
            )}

            {toolbarLayout.dock === 'right' && (
              <div className="pointer-events-none absolute right-3 inset-y-3 z-[50] flex flex-row-reverse items-center gap-2 max-w-[calc(100%-24px)]">
                {mainToolbarNode}
                {hasSecondaryStrip && secondaryStripNode}
                {hasPopoverOpen && (
                  <div className="flex flex-col items-end gap-2">
                    {popoverNodes}
                  </div>
                )}
              </div>
            )}

            {toolbarLayout.dock === 'floating' && (
              <>
                <div
                  style={{
                    left: `${floatingToolbarPos.x}px`,
                    top: `${floatingToolbarPos.y}px`,
                  }}
                  className="pointer-events-none absolute z-[50] max-w-[calc(100%-16px)] max-h-[calc(100%-16px)]"
                >
                  <div className="relative">
                    {mainToolbarNode}
                    {isToolbarVertical && hasSecondaryStrip && (
                      <div
                        className={`pointer-events-none absolute top-0 max-h-full z-[49] ${
                          floatingToolbarPos.x > workspaceSize.width / 2
                            ? 'right-[calc(100%+8px)]'
                            : 'left-[calc(100%+8px)]'
                        }`}
                      >
                        {secondaryStripNode}
                      </div>
                    )}
                    {hasPopoverOpen && (
                      <div
                        className={`pointer-events-none absolute z-[55] ${
                          floatingToolbarPos.y > workspaceSize.height / 2
                            ? 'bottom-[calc(100%+8px)]'
                            : 'top-[calc(100%+8px)]'
                        } ${
                          floatingToolbarPos.x > workspaceSize.width / 2
                            ? 'right-0'
                            : 'left-0'
                        }`}
                      >
                        {popoverNodes}
                      </div>
                    )}
                  </div>
                </div>

                {!isToolbarVertical && hasSecondaryStrip && (
                  <div
                    className={`pointer-events-none absolute inset-x-0 z-[48] flex justify-center px-3 ${
                      floatingToolbarPos.y > workspaceSize.height * 0.55
                        ? 'top-3'
                        : 'bottom-3 pb-[env(safe-area-inset-bottom)]'
                    }`}
                  >
                    {secondaryStripNode}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {slash.active && (
        <SlashMenu
          query={slash.query}
          position={slash.position}
          onSelect={handleSlashSelect}
          onClose={() => setSlash((prev) => ({ ...prev, active: false }))}
        />
      )}
    </div>
  );
}
