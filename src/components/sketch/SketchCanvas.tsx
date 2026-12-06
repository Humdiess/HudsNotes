'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import rough from 'roughjs';
import type {
  SketchElement,
  SketchPaperStyle,
  SketchPoint,
  SketchRenderStyle,
  SketchScene,
} from '@/types/note';
import {
  ArrowIcon,
  CloseIcon,
  CollapseIcon,
  CursorIcon,
  DiamondIcon,
  DownloadIcon,
  EllipseIcon,
  EraserIcon,
  ExpandIcon,
  HighlighterIcon,
  LineIcon,
  PenIcon,
  RectIcon,
  RedoIcon,
  TextToolIcon,
  TrashIcon,
  UndoIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

type ToolId =
  | 'select'
  | 'freehand'
  | 'highlighter'
  | 'rect'
  | 'ellipse'
  | 'diamond'
  | 'line'
  | 'arrow'
  | 'text'
  | 'eraser';

interface SketchCanvasProps {
  scene: SketchScene;
  readOnly?: boolean;
  onChange: (nextScene: SketchScene) => void;
  onRemoveBlock?: () => void;
}

const COLOR_SWATCHES = [
  { id: 'auto', label: 'Tinta utama', light: '#1C1C1E', dark: '#F5F5F7' },
  { id: '#B45309', label: 'Amber', light: '#B45309', dark: '#F59E0B' },
  { id: '#1D4ED8', label: 'Biru tinta', light: '#1D4ED8', dark: '#60A5FA' },
  { id: '#B91C1C', label: 'Merah bata', light: '#B91C1C', dark: '#F87171' },
  { id: '#15803D', label: 'Hijau daun', light: '#15803D', dark: '#4ADE80' },
  { id: '#6D28D9', label: 'Ungu', light: '#6D28D9', dark: '#C084FC' },
];

const WIDTH_OPTIONS = [
  { value: 2, label: 'Tipis' },
  { value: 3.5, label: 'Sedang' },
  { value: 6, label: 'Tebal' },
];

function resolveStrokeColor(color: string, theme: 'light' | 'dark'): string {
  const match = COLOR_SWATCHES.find((s) => s.id === color);
  if (match) return theme === 'dark' ? match.dark : match.light;
  if (color === 'auto') return theme === 'dark' ? '#F5F5F7' : '#1C1C1E';
  return color;
}

function getElementBounds(el: SketchElement): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if ('points' in el) {
    if (el.points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
    let minX = el.points[0].x;
    let maxX = el.points[0].x;
    let minY = el.points[0].y;
    let maxY = el.points[0].y;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: Math.max(8, maxX - minX), h: Math.max(8, maxY - minY) };
  }
  if ('text' in el) {
    const lines = el.text.split('\n');
    const maxChars = Math.max(...lines.map((l) => l.length), 1);
    const estW = Math.max(40, maxChars * (el.fontSize * 0.6));
    const estH = Math.max(el.fontSize * 1.3, lines.length * el.fontSize * 1.35);
    return { x: el.x, y: el.y - el.fontSize, w: estW, h: estH };
  }
  const minX = Math.min(el.x, el.x + el.width);
  const minY = Math.min(el.y, el.y + el.height);
  return {
    x: minX,
    y: minY,
    w: Math.max(8, Math.abs(el.width)),
    h: Math.max(8, Math.abs(el.height)),
  };
}

function hitTestElement(el: SketchElement, pt: SketchPoint, pad = 10): boolean {
  const b = getElementBounds(el);
  return (
    pt.x >= b.x - pad &&
    pt.x <= b.x + b.w + pad &&
    pt.y >= b.y - pad &&
    pt.y <= b.y + b.h + pad
  );
}

function translateElement(el: SketchElement, dx: number, dy: number): SketchElement {
  if ('points' in el) {
    return {
      ...el,
      points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    };
  }
  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
  };
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: SketchPoint[],
  color: string,
  width: number,
  opacity: number
) {
  if (points.length === 0) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (points[i].x + points[i + 1].x) / 2;
      const midY = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPaperPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  paper: SketchPaperStyle,
  gridColor: string
) {
  if (paper === 'blank') return;
  ctx.save();
  ctx.fillStyle = gridColor;
  ctx.strokeStyle = gridColor;

  if (paper === 'dots') {
    const gap = 22;
    for (let x = gap; x < width; x += gap) {
      for (let y = gap; y < height; y += gap) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (paper === 'lines') {
    const gap = 28;
    ctx.lineWidth = 1;
    for (let y = gap; y < height; y += gap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderSketchElement(
  ctx: CanvasRenderingContext2D,
  rc: ReturnType<typeof rough.canvas>,
  el: SketchElement,
  renderStyle: SketchRenderStyle,
  theme: 'light' | 'dark'
) {
  const color = resolveStrokeColor(el.strokeColor, theme);
  const roughness = renderStyle === 'sketch' ? 1.55 : 0;
  const bowing = renderStyle === 'sketch' ? 1.2 : 0;

  if (el.type === 'freehand' || el.type === 'highlighter') {
    const width = el.type === 'highlighter' ? el.strokeWidth * 4.2 : el.strokeWidth;
    const opacity = el.type === 'highlighter' ? 0.34 : el.opacity;
    drawSmoothStroke(ctx, el.points, color, width, opacity);
    return;
  }

  if (el.type === 'text') {
    ctx.save();
    ctx.globalAlpha = el.opacity;
    ctx.fillStyle = color;
    const family =
      el.fontFamily === 'comic'
        ? '"Comic Neue", "Comic Sans MS", "Comic Sans", cursive'
        : '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", sans-serif';
    ctx.font = `700 ${el.fontSize}px ${family}`;
    ctx.textBaseline = 'alphabetic';
    const lines = el.text.split('\n');
    lines.forEach((line, idx) => {
      ctx.fillText(line, el.x, el.y + idx * el.fontSize * 1.32);
    });
    ctx.restore();
    return;
  }

  const options = {
    stroke: color,
    strokeWidth: el.strokeWidth,
    roughness,
    bowing,
    seed: el.seed,
  };

  ctx.save();
  ctx.globalAlpha = el.opacity;

  if (el.type === 'rect') {
    rc.rectangle(el.x, el.y, el.width, el.height, options);
  } else if (el.type === 'ellipse') {
    rc.ellipse(
      el.x + el.width / 2,
      el.y + el.height / 2,
      Math.abs(el.width),
      Math.abs(el.height),
      options
    );
  } else if (el.type === 'diamond') {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    rc.polygon(
      [
        [cx, el.y],
        [el.x + el.width, cy],
        [cx, el.y + el.height],
        [el.x, cy],
      ],
      options
    );
  } else if (el.type === 'line' || el.type === 'arrow') {
    const x2 = el.x + el.width;
    const y2 = el.y + el.height;
    rc.line(el.x, el.y, x2, y2, options);

    if (el.type === 'arrow' && Math.hypot(el.width, el.height) > 6) {
      const angle = Math.atan2(el.height, el.width);
      const headLen = Math.max(12, el.strokeWidth * 4);
      const a1 = angle - Math.PI / 6.5;
      const a2 = angle + Math.PI / 6.5;
      rc.line(
        x2,
        y2,
        x2 - headLen * Math.cos(a1),
        y2 - headLen * Math.sin(a1),
        options
      );
      rc.line(
        x2,
        y2,
        x2 - headLen * Math.cos(a2),
        y2 - headLen * Math.sin(a2),
        options
      );
    }
  }

  ctx.restore();
}

export function SketchCanvas({
  scene,
  readOnly = false,
  onChange,
  onRemoveBlock,
}: SketchCanvasProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  const [tool, setTool] = useState<ToolId>('freehand');
  const [strokeColor, setStrokeColor] = useState<string>('auto');
  const [strokeWidth, setStrokeWidth] = useState<number>(3.5);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 680, height: 380 });
  const [draftElement, setDraftElement] = useState<SketchElement | null>(null);
  const [undoStack, setUndoStack] = useState<SketchElement[][]>([]);
  const [redoStack, setRedoStack] = useState<SketchElement[][]>([]);
  const [pendingText, setPendingText] = useState<{
    x: number;
    y: number;
    value: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const dragStateRef = useRef<{
    mode: 'draw' | 'move' | 'erase' | null;
    startPt: SketchPoint;
    lastPt: SketchPoint;
    movingId?: string;
    movedSnapshot?: SketchElement[];
  }>({ mode: null, startPt: { x: 0, y: 0 }, lastPt: { x: 0, y: 0 } });

  const commitElements = useCallback(
    (nextElements: SketchElement[], pushUndo = true) => {
      if (pushUndo) {
        setUndoStack((prev) => [...prev.slice(-39), scene.elements]);
        setRedoStack([]);
      }
      onChange({
        ...scene,
        elements: nextElements,
      });
    },
    [onChange, scene]
  );

  // Measure canvas container smoothly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.max(280, Math.floor(rect.width));
      const nextH = isFullscreen
        ? Math.max(360, Math.floor(window.innerHeight - 156))
        : 380;
      setCanvasSize({ width: nextW, height: nextH });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [isFullscreen]);

  // Escape closes fullscreen or pending text
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (pendingText) {
          setPendingText(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        } else if (selectedId) {
          setSelectedId(null);
        }
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId &&
        !pendingText &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        !(document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        e.preventDefault();
        commitElements(scene.elements.filter((item) => item.id !== selectedId));
        setSelectedId(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitElements, isFullscreen, pendingText, scene.elements, selectedId]);

  useEffect(() => {
    if (pendingText) {
      requestAnimationFrame(() => textInputRef.current?.focus());
    }
  }, [pendingText]);

  // Render canvas at crisp DPR
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bgColor = theme === 'dark' ? '#1B1B1F' : '#FFFFFF';
    const gridColor = theme === 'dark' ? '#2F2F36' : '#DFDCD4';

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);
    drawPaperPattern(ctx, canvasSize.width, canvasSize.height, scene.paper, gridColor);

    const rc = rough.canvas(canvas);
    const renderList = draftElement
      ? [...scene.elements, draftElement]
      : scene.elements;

    for (const item of renderList) {
      renderSketchElement(ctx, rc, item, scene.renderStyle, theme);
    }

    if (selectedId) {
      const target = scene.elements.find((el) => el.id === selectedId);
      if (target) {
        const b = getElementBounds(target);
        ctx.save();
        ctx.strokeStyle = theme === 'dark' ? '#F0A830' : '#9A5400';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
        ctx.restore();
      }
    }
  }, [canvasSize, draftElement, scene, selectedId, theme]);

  function getPointerPoint(e: React.PointerEvent<HTMLCanvasElement>): SketchPoint {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function commitPendingText() {
    if (!pendingText) return;
    const trimmed = pendingText.value.trim();
    if (trimmed) {
      const nextEl: SketchElement = {
        id: crypto.randomUUID(),
        type: 'text',
        x: pendingText.x,
        y: pendingText.y + 18,
        text: trimmed,
        fontSize: strokeWidth >= 5 ? 24 : strokeWidth >= 3 ? 19 : 16,
        fontFamily: scene.renderStyle === 'sketch' ? 'comic' : 'sans',
        strokeColor,
        strokeWidth,
        opacity: 1,
        seed: Math.floor(Math.random() * 100000),
      };
      commitElements([...scene.elements, nextEl]);
    }
    setPendingText(null);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (readOnly) return;
    if (pendingText) {
      commitPendingText();
      return;
    }

    const pt = getPointerPoint(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    setConfirmClear(false);

    if (tool === 'text') {
      setSelectedId(null);
      setPendingText({ x: pt.x, y: pt.y, value: '' });
      return;
    }

    if (tool === 'select') {
      const hit = [...scene.elements].reverse().find((el) => hitTestElement(el, pt));
      setSelectedId(hit ? hit.id : null);
      if (hit) {
        dragStateRef.current = {
          mode: 'move',
          startPt: pt,
          lastPt: pt,
          movingId: hit.id,
          movedSnapshot: scene.elements,
        };
      }
      return;
    }

    if (tool === 'eraser') {
      setSelectedId(null);
      dragStateRef.current = { mode: 'erase', startPt: pt, lastPt: pt };
      const remaining = scene.elements.filter((el) => !hitTestElement(el, pt, 12));
      if (remaining.length !== scene.elements.length) {
        commitElements(remaining);
      }
      return;
    }

    setSelectedId(null);
    dragStateRef.current = { mode: 'draw', startPt: pt, lastPt: pt };
    const id = crypto.randomUUID();
    const seed = Math.floor(Math.random() * 100000);

    if (tool === 'freehand' || tool === 'highlighter') {
      setDraftElement({
        id,
        type: tool,
        points: [pt],
        strokeColor,
        strokeWidth,
        opacity: tool === 'highlighter' ? 0.35 : 1,
        seed,
      });
    } else {
      setDraftElement({
        id,
        type: tool,
        x: pt.x,
        y: pt.y,
        width: 1,
        height: 1,
        strokeColor,
        strokeWidth,
        opacity: 1,
        seed,
      });
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragStateRef.current;
    if (!drag.mode) return;
    const pt = getPointerPoint(e);

    if (drag.mode === 'erase') {
      const remaining = scene.elements.filter((el) => !hitTestElement(el, pt, 12));
      if (remaining.length !== scene.elements.length) {
        commitElements(remaining);
      }
      return;
    }

    if (drag.mode === 'move' && drag.movingId) {
      const dx = pt.x - drag.lastPt.x;
      const dy = pt.y - drag.lastPt.y;
      drag.lastPt = pt;
      onChange({
        ...scene,
        elements: scene.elements.map((el) =>
          el.id === drag.movingId ? translateElement(el, dx, dy) : el
        ),
      });
      return;
    }

    if (drag.mode === 'draw' && draftElement) {
      if ('points' in draftElement) {
        const prev = draftElement.points[draftElement.points.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2.5) {
          setDraftElement({
            ...draftElement,
            points: [...draftElement.points, pt],
          });
        }
      } else if (!('text' in draftElement)) {
        setDraftElement({
          ...draftElement,
          width: pt.x - drag.startPt.x,
          height: pt.y - drag.startPt.y,
        });
      }
    }
  }

  function handlePointerUp() {
    const drag = dragStateRef.current;
    if (drag.mode === 'draw' && draftElement) {
      commitElements([...scene.elements, draftElement]);
      setDraftElement(null);
    } else if (drag.mode === 'move' && drag.movedSnapshot) {
      setUndoStack((prev) => [...prev.slice(-39), drag.movedSnapshot!]);
      setRedoStack([]);
    }
    dragStateRef.current = {
      mode: null,
      startPt: { x: 0, y: 0 },
      lastPt: { x: 0, y: 0 },
    };
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, scene.elements]);
    onChange({ ...scene, elements: previous });
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, scene.elements]);
    onChange({ ...scene, elements: next });
  }

  function cyclePaper() {
    const order: SketchPaperStyle[] = ['dots', 'lines', 'blank'];
    const next = order[(order.indexOf(scene.paper) + 1) % order.length];
    onChange({ ...scene, paper: next });
  }

  function toggleRenderStyle() {
    onChange({
      ...scene,
      renderStyle: scene.renderStyle === 'sketch' ? 'clean' : 'sketch',
    });
  }

  function handleExportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `hudsnotes-coretan-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  const tools: Array<{ id: ToolId; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Pilih & geser', icon: <CursorIcon size={16} /> },
    { id: 'freehand', label: 'Pena bebas', icon: <PenIcon size={16} /> },
    { id: 'highlighter', label: 'Stabilo', icon: <HighlighterIcon size={16} /> },
    { id: 'rect', label: 'Kotak', icon: <RectIcon size={16} /> },
    { id: 'ellipse', label: 'Lingkaran', icon: <EllipseIcon size={16} /> },
    { id: 'diamond', label: 'Belah ketupat', icon: <DiamondIcon size={16} /> },
    { id: 'arrow', label: 'Panah', icon: <ArrowIcon size={16} /> },
    { id: 'line', label: 'Garis', icon: <LineIcon size={16} /> },
    { id: 'text', label: 'Teks Comic', icon: <TextToolIcon size={16} /> },
    { id: 'eraser', label: 'Penghapus', icon: <EraserIcon size={16} /> },
  ];

  const paperLabel =
    scene.paper === 'dots' ? 'Titik' : scene.paper === 'lines' ? 'Garis' : 'Polos';

  const wrapperClasses = isFullscreen
    ? 'fixed inset-0 z-[85] bg-[var(--bg-canvas)] p-3 sm:p-5 flex flex-col'
    : 'my-4 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden';

  return (
    <section
      aria-label="Kanvas coret-coret"
      contentEditable={false}
      className={wrapperClasses}
    >
      {/* Top Compact Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <div
          role="toolbar"
          aria-label="Alat gambar"
          className="flex flex-wrap items-center gap-0.5"
        >
          {tools.map((item) => {
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                title={item.label}
                onClick={() => setTool(item.id)}
                className={`w-9 h-9 inline-flex items-center justify-center rounded-[9px] transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Urungkan coretan"
            title="Urungkan"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <UndoIcon size={15} />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Ulangi coretan"
            title="Ulangi"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35"
          >
            <RedoIcon size={15} />
          </button>

          <button
            type="button"
            onClick={toggleRenderStyle}
            title="Ubah gaya sketsa Excalidraw atau rapi"
            className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] font-comic-note"
          >
            {scene.renderStyle === 'sketch' ? 'Sketsa' : 'Rapi'}
          </button>

          <button
            type="button"
            onClick={cyclePaper}
            title="Ubah latar kertas kanvas"
            className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {paperLabel}
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            aria-label="Unduh coretan sebagai PNG"
            title="Unduh PNG"
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <DownloadIcon size={15} />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            aria-label={isFullscreen ? 'Keluar layar penuh' : 'Perbesar kanvas'}
            title={isFullscreen ? 'Kecilkan' : 'Layar penuh'}
            className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {isFullscreen ? <CollapseIcon size={15} /> : <ExpandIcon size={15} />}
          </button>

          {onRemoveBlock && !isFullscreen && (
            <button
              type="button"
              onClick={onRemoveBlock}
              aria-label="Hapus blok kanvas"
              title="Hapus kanvas dari catatan"
              className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
            >
              <CloseIcon size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Drawing Surface */}
      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden ${isFullscreen ? 'flex-1 min-h-0' : ''}`}
      >
        <canvas
          ref={canvasRef}
          width={canvasSize.width}
          height={canvasSize.height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            width: `${canvasSize.width}px`,
            height: `${canvasSize.height}px`,
            touchAction: 'none',
          }}
          className={`block select-none ${
            tool === 'select'
              ? 'cursor-default'
              : tool === 'text'
                ? 'cursor-text'
                : 'cursor-crosshair'
          }`}
        />

        {scene.elements.length === 0 && !draftElement && !pendingText && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <p className="font-comic-note text-base text-[var(--text-secondary)] text-center">
              Coret bebas di sini, gambar panah & diagram, atau klik Teks untuk catatan tulisan tangan.
            </p>
          </div>
        )}

        {pendingText && (
          <div
            style={{
              left: `${Math.min(Math.max(8, pendingText.x), Math.max(8, canvasSize.width - 200))}px`,
              top: `${Math.min(Math.max(8, pendingText.y - 6), Math.max(8, canvasSize.height - 64))}px`,
            }}
            className="absolute z-20"
          >
            <textarea
              ref={textInputRef}
              rows={2}
              value={pendingText.value}
              aria-label="Teks coretan"
              placeholder="Ketik teks..."
              onChange={(e) =>
                setPendingText((prev) =>
                  prev ? { ...prev, value: e.target.value } : null
                )
              }
              onBlur={commitPendingText}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitPendingText();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setPendingText(null);
                }
              }}
              style={{ color: resolveStrokeColor(strokeColor, theme) }}
              className={`min-w-[170px] max-w-[260px] px-2 py-1 rounded-[8px] bg-[var(--bg-elevated)] border border-[var(--accent)] text-lg font-bold resize-none ${
                scene.renderStyle === 'sketch' ? 'font-comic-note' : ''
              }`}
            />
          </div>
        )}
      </div>

      {/* Bottom Compact Ink & Width Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Warna tinta">
            {COLOR_SWATCHES.map((swatch) => {
              const active = strokeColor === swatch.id;
              const hex = theme === 'dark' ? swatch.dark : swatch.light;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  aria-label={swatch.label}
                  aria-pressed={active}
                  title={swatch.label}
                  onClick={() => setStrokeColor(swatch.id)}
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-transform ${
                    active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-sidebar)] scale-105' : 'hover:scale-105'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: hex }}
                  />
                </button>
              );
            })}
          </div>

          <span aria-hidden="true" className="h-4 w-px bg-[var(--border-subtle)]" />

          <div className="flex items-center gap-1" role="group" aria-label="Ketebalan garis">
            {WIDTH_OPTIONS.map((opt) => {
              const active = strokeWidth === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStrokeWidth(opt.value)}
                  className={`min-h-[30px] px-2.5 rounded-[7px] text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-control)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {selectedId && (
            <button
              type="button"
              onClick={() => {
                commitElements(scene.elements.filter((el) => el.id !== selectedId));
                setSelectedId(null);
              }}
              className="min-h-[30px] px-2.5 rounded-[7px] text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
            >
              Hapus objek
            </button>
          )}

          {scene.elements.length > 0 &&
            (confirmClear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    commitElements([]);
                    setSelectedId(null);
                    setConfirmClear(false);
                  }}
                  className="min-h-[30px] px-2.5 rounded-[7px] bg-[var(--danger)] text-white text-xs font-semibold"
                >
                  Ya, bersihkan
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[30px] px-2 rounded-[7px] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-[7px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <TrashIcon size={13} />
                <span>Bersihkan</span>
              </button>
            ))}
        </div>
      </div>
    </section>
  );
}
