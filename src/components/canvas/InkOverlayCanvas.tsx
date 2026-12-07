'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import rough from 'roughjs';
import type {
  CanvasImageItem,
  CanvasTableItem,
  CanvasTextBox,
  EraserMode,
  PenPreset,
  SelectMode,
  SketchElement,
  SketchPoint,
  SketchRenderStyle,
  SketchShapeKind,
  StabilizerLevel,
} from '@/types/note';
import {
  boxInsideLasso,
  elementIntersectsLasso,
  eraseElementPartially,
  finalizeSmoothedPoints,
  getElementBounds,
  getTextBoxTightBounds,
  hitTestElement,
  rectsIntersect,
  renderSketchElement,
  scaleElementInBox,
  snapAngleDeg,
  stabilizeIncomingPoint,
  translateElement,
  type RectBox,
} from '@/components/canvas/ink-geometry';
import { useTheme } from '@/components/ThemeProvider';
import { CopyIcon, TrashIcon } from '@/components/icons/Icons';

export type InkToolId =
  | 'freehand'
  | 'highlighter'
  | SketchShapeKind
  | 'select'
  | 'eraser';

export interface MultiSelection {
  strokeIds: string[];
  textBoxIds: string[];
  imageIds: string[];
  tableIds: string[];
}

export const EMPTY_SELECTION: MultiSelection = {
  strokeIds: [],
  textBoxIds: [],
  imageIds: [],
  tableIds: [],
};

export function countSelected(sel: MultiSelection): number {
  return (
    sel.strokeIds.length +
    sel.textBoxIds.length +
    sel.imageIds.length +
    sel.tableIds.length
  );
}

export type ResizeHandleId = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

export interface ResizeGroupSnapshot {
  strokes: SketchElement[];
  images: CanvasImageItem[];
  tables: CanvasTableItem[];
  textBoxes: CanvasTextBox[];
}

interface InkOverlayCanvasProps {
  width: number;
  height: number;
  zoom: number;
  strokes: SketchElement[];
  remoteLiveStrokes?: SketchElement[];
  textBoxes: CanvasTextBox[];
  images: CanvasImageItem[];
  tables: CanvasTableItem[];
  renderStyle: SketchRenderStyle;
  activeTool: InkToolId | null;
  penPreset: PenPreset;
  stabilizer: StabilizerLevel;
  eraserMode: EraserMode;
  eraserRadius: number;
  selectMode: SelectMode;
  strokeColor: string;
  strokeWidth: number;
  shapeFilled: boolean;
  selection: MultiSelection;
  onSelectionChange: (next: MultiSelection) => void;
  onCommitStrokes: (next: SketchElement[], pushHistory?: boolean) => void;
  onMoveSelectedGroup: (dx: number, dy: number, commitHistory: boolean) => void;
  onResizeSelectedGroup: (
    fromBox: RectBox,
    toBox: RectBox,
    snapshot: ResizeGroupSnapshot,
    commitHistory: boolean
  ) => void;
  onRotateSelectedGroup?: (
    center: SketchPoint,
    deltaDeg: number,
    snapshot: ResizeGroupSnapshot,
    commitHistory: boolean
  ) => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
  onRecolorSelection: (color: string) => void;
  onLiveStroke?: (stroke: SketchElement | null) => void;
  onExpandHeight?: (neededY: number) => void;
  isMultiTouchRef?: React.RefObject<boolean>;
  registerCancelGesture?: (cancelFn: (() => void) | null) => void;
}

function getBoxForTextBox(tb: CanvasTextBox): RectBox {
  return getTextBoxTightBounds(tb);
}

function getBoxForTable(tbl: CanvasTableItem): RectBox {
  return {
    x: tbl.x,
    y: tbl.y,
    w: tbl.width,
    h: Math.max(88, tbl.rows.length * 40),
  };
}

function computeCombinedBounds(
  selection: MultiSelection,
  strokes: SketchElement[],
  textBoxes: CanvasTextBox[],
  images: CanvasImageItem[],
  tables: CanvasTableItem[]
): RectBox | null {
  const boxes: RectBox[] = [];

  for (const s of strokes) {
    if (selection.strokeIds.includes(s.id)) boxes.push(getElementBounds(s));
  }
  for (const tb of textBoxes) {
    if (selection.textBoxIds.includes(tb.id)) boxes.push(getBoxForTextBox(tb));
  }
  for (const img of images) {
    if (selection.imageIds.includes(img.id)) {
      boxes.push({ x: img.x, y: img.y, w: img.width, h: img.height });
    }
  }
  for (const tbl of tables) {
    if (selection.tableIds.includes(tbl.id)) boxes.push(getBoxForTable(tbl));
  }

  if (boxes.length === 0) return null;
  let minX = boxes[0].x;
  let minY = boxes[0].y;
  let maxX = boxes[0].x + boxes[0].w;
  let maxY = boxes[0].y + boxes[0].h;
  for (const b of boxes) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  return { x: minX, y: minY, w: Math.max(16, maxX - minX), h: Math.max(16, maxY - minY) };
}

export function InkOverlayCanvas({
  width,
  height,
  zoom,
  strokes,
  remoteLiveStrokes = [],
  textBoxes,
  images,
  tables,
  renderStyle,
  activeTool,
  penPreset,
  stabilizer,
  eraserMode,
  eraserRadius,
  selectMode,
  strokeColor,
  strokeWidth,
  shapeFilled,
  selection,
  onSelectionChange,
  onCommitStrokes,
  onMoveSelectedGroup,
  onResizeSelectedGroup,
  onRotateSelectedGroup,
  onDuplicateSelection,
  onDeleteSelection,
  onRecolorSelection,
  onLiveStroke,
  onExpandHeight,
  isMultiTouchRef,
  registerCancelGesture,
}: InkOverlayCanvasProps) {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [draft, setDraft] = useState<SketchElement | null>(null);
  const draftRef = useRef<SketchElement | null>(null);

  const [lassoPoints, setLassoPoints] = useState<SketchPoint[]>([]);
  const lassoRef = useRef<SketchPoint[]>([]);

  const [marqueeBox, setMarqueeBox] = useState<RectBox | null>(null);
  const marqueeRef = useRef<RectBox | null>(null);

  const [eraserCursor, setEraserCursor] = useState<SketchPoint | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const [liveResizeBox, setLiveResizeBox] = useState<RectBox | null>(null);
  const [liveRotateDeg, setLiveRotateDeg] = useState<number | null>(null);

  const strokesRef = useRef(strokes);
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  const activeTouchPointersRef = useRef<Set<number>>(new Set());
  const multiTouchLockRef = useRef(false);
  const touchCooldownUntilRef = useRef(0);
  const pendingTouchRef = useRef<{
    pointerId: number;
    pt: SketchPoint;
    tool: InkToolId;
    shiftKey: boolean;
    timer: number | null;
  } | null>(null);

  const updateDraft = useCallback(
    (next: SketchElement | null) => {
      draftRef.current = next;
      setDraft(next);
      onLiveStroke?.(next);
    },
    [onLiveStroke]
  );

  const dragRef = useRef<{
    mode: 'draw' | 'move-group' | 'resize-group' | 'rotate-group' | 'lasso' | 'marquee' | 'erase' | null;
    pointerId?: number;
    startPt: SketchPoint;
    lastPt: SketchPoint;
    moved: boolean;
    movedTotal?: { dx: number; dy: number };
    eraseDirty?: boolean;
    resizeHandle?: ResizeHandleId;
    initialBox?: RectBox;
    rotateCenter?: SketchPoint;
    rotateStartRad?: number;
    strokeSnapshot?: SketchElement[];
    groupSnapshot?: ResizeGroupSnapshot;
  }>({ mode: null, startPt: { x: 0, y: 0 }, lastPt: { x: 0, y: 0 }, moved: false });

  const clearPendingTouch = useCallback(() => {
    if (pendingTouchRef.current?.timer !== null && pendingTouchRef.current?.timer !== undefined) {
      window.clearTimeout(pendingTouchRef.current.timer);
    }
    pendingTouchRef.current = null;
  }, []);

  const cancelActiveGesture = useCallback(
    (lockMultiTouch = false) => {
      if (lockMultiTouch) {
        multiTouchLockRef.current = true;
        touchCooldownUntilRef.current = performance.now() + 150;
      }
      clearPendingTouch();

      const drag = dragRef.current;
      if (drag.pointerId !== undefined && canvasRef.current) {
        try {
          if (canvasRef.current.hasPointerCapture(drag.pointerId)) {
            canvasRef.current.releasePointerCapture(drag.pointerId);
          }
        } catch {
          // Ignore non-captured pointers
        }
      }

      if (drag.mode === 'draw' || draftRef.current) {
        updateDraft(null);
      } else if (drag.mode === 'erase' && drag.eraseDirty && drag.strokeSnapshot) {
        strokesRef.current = drag.strokeSnapshot;
        onCommitStrokes(drag.strokeSnapshot, false);
      } else if (
        drag.mode === 'resize-group' &&
        drag.moved &&
        drag.initialBox &&
        drag.groupSnapshot
      ) {
        onResizeSelectedGroup(drag.initialBox, drag.initialBox, drag.groupSnapshot, false);
      } else if (
        drag.mode === 'rotate-group' &&
        drag.moved &&
        drag.rotateCenter &&
        drag.groupSnapshot
      ) {
        onRotateSelectedGroup?.(drag.rotateCenter, 0, drag.groupSnapshot, false);
      } else if (drag.mode === 'move-group' && drag.moved && drag.movedTotal) {
        onMoveSelectedGroup(-drag.movedTotal.dx, -drag.movedTotal.dy, false);
      }

      if (lassoRef.current.length > 0) {
        lassoRef.current = [];
        setLassoPoints([]);
      }
      if (marqueeRef.current) {
        marqueeRef.current = null;
        setMarqueeBox(null);
      }
      setEraserCursor(null);
      setLiveResizeBox(null);
      setLiveRotateDeg(null);

      dragRef.current = {
        mode: null,
        startPt: { x: 0, y: 0 },
        lastPt: { x: 0, y: 0 },
        moved: false,
      };
    },
    [clearPendingTouch, onCommitStrokes, onMoveSelectedGroup, onResizeSelectedGroup, onRotateSelectedGroup, updateDraft]
  );

  useEffect(() => {
    if (!registerCancelGesture) return;
    registerCancelGesture(() => cancelActiveGesture(true));
    return () => registerCancelGesture(null);
  }, [cancelActiveGesture, registerCancelGesture]);

  useEffect(() => {
    const canvas = canvasRef.current;
    function onCanvasTouchStart(e: TouchEvent) {
      if (e.touches.length >= 2) {
        cancelActiveGesture(true);
      }
    }
    function onWindowTouchEnd(e: TouchEvent) {
      if (e.touches.length === 0) {
        activeTouchPointersRef.current.clear();
        if (multiTouchLockRef.current) {
          multiTouchLockRef.current = false;
          touchCooldownUntilRef.current = performance.now() + 150;
        }
      }
    }
    canvas?.addEventListener('touchstart', onCanvasTouchStart, { passive: true });
    window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onWindowTouchEnd, { passive: true });
    return () => {
      clearPendingTouch();
      canvas?.removeEventListener('touchstart', onCanvasTouchStart);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
    };
  }, [cancelActiveGesture, clearPendingTouch]);

  const selectionBounds = useMemo(
    () =>
      activeTool === 'select'
        ? computeCombinedBounds(selection, strokes, textBoxes, images, tables)
        : null,
    [activeTool, images, selection, strokes, tables, textBoxes]
  );

  const totalSelected = countSelected(selection);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const rc = rough.canvas(canvas);
    const all = [
      ...strokes,
      ...remoteLiveStrokes,
      ...(draft ? [draft] : []),
    ];
    for (const item of all) {
      renderSketchElement(ctx, rc, item, renderStyle, theme);
    }

    const accent = theme === 'dark' ? '#F0A830' : '#9A5400';

    // Solid accent selection box + 4 circular corner handles + 4 pill side handles
    if (activeTool === 'select' && selectionBounds && totalSelected > 0) {
      const pad = 6;
      const bx = selectionBounds.x - pad;
      const by = selectionBounds.y - pad;
      const bw = selectionBounds.w + pad * 2;
      const bh = selectionBounds.h + pad * 2;

      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = theme === 'dark' ? 'rgba(240,168,48,0.06)' : 'rgba(154,84,0,0.04)';
      ctx.lineWidth = 1.75;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);

      const handleFill = theme === 'dark' ? '#1C1C1F' : '#FFFFFF';
      ctx.fillStyle = handleFill;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;

      // 4 side pill handles (when box is large enough so handles don't collide)
      const drawPill = (cx: number, cy: number, pw: number, ph: number) => {
        const r = Math.min(pw, ph) / 2;
        ctx.beginPath();
        ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, r);
        ctx.fill();
        ctx.stroke();
      };
      if (bw >= 44) {
        drawPill(bx + bw / 2, by, 18, 6);
        drawPill(bx + bw / 2, by + bh, 18, 6);
      }
      if (bh >= 44) {
        drawPill(bx, by + bh / 2, 6, 18);
        drawPill(bx + bw, by + bh / 2, 6, 18);
      }

      // 4 circular corner handles
      const corners = [
        [bx, by],
        [bx + bw, by],
        [bx, by + bh],
        [bx + bw, by + bh],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Bottom-center Rotate Stem + Circular Knob
      if (onRotateSelectedGroup) {
        const rx = bx + bw / 2;
        const stemTop = by + bh + 3;
        const knobY = by + bh + 26;
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(rx, stemTop);
        ctx.lineTo(rx, knobY - 7);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(rx, knobY, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crisp circular arrow glyph inside rotate knob
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(rx, knobY, 3.6, -Math.PI * 0.85, Math.PI * 0.7);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // Active Lasso freehand selection outline
    if (lassoPoints.length >= 2) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = theme === 'dark' ? 'rgba(240,168,48,0.12)' : 'rgba(154,84,0,0.09)';
      ctx.lineWidth = 1.75;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
      for (let i = 1; i < lassoPoints.length; i++) {
        ctx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Active Box marquee selection outline
    if (marqueeBox) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = theme === 'dark' ? 'rgba(240,168,48,0.12)' : 'rgba(154,84,0,0.09)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(marqueeBox.x, marqueeBox.y, marqueeBox.w, marqueeBox.h);
      ctx.strokeRect(marqueeBox.x, marqueeBox.y, marqueeBox.w, marqueeBox.h);
      ctx.restore();
    }

    // Eraser brush circle preview
    if (activeTool === 'eraser' && eraserCursor) {
      ctx.save();
      ctx.strokeStyle = theme === 'dark' ? '#FF756B' : '#B8251A';
      ctx.fillStyle = theme === 'dark' ? 'rgba(255,117,107,0.14)' : 'rgba(184,37,26,0.10)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(eraserCursor.x, eraserCursor.y, eraserRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }, [
    activeTool,
    draft,
    eraserCursor,
    eraserRadius,
    height,
    lassoPoints,
    marqueeBox,
    onRotateSelectedGroup,
    remoteLiveStrokes,
    renderStyle,
    selectionBounds,
    strokes,
    theme,
    totalSelected,
    width,
  ]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  function getPt(e: React.PointerEvent<HTMLCanvasElement>): SketchPoint {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = zoom > 0 ? zoom : 1;
    return {
      x: (e.clientX - rect.left) / scale,
      y: (e.clientY - rect.top) / scale,
    };
  }

  function applyEraserAt(pt: SketchPoint) {
    const currentStrokes = strokesRef.current;
    const pushHistory = !dragRef.current.eraseDirty;

    if (eraserMode === 'stroke') {
      const remaining = currentStrokes.filter(
        (s) => !hitTestElement(s, pt, Math.max(12, eraserRadius))
      );
      if (remaining.length !== currentStrokes.length) {
        dragRef.current.eraseDirty = true;
        strokesRef.current = remaining;
        onCommitStrokes(remaining, pushHistory);
      }
      return;
    }

    // Partial (area) vector eraser: splits freehand strokes cleanly around eraser radius
    let changed = false;
    const nextStrokes: SketchElement[] = [];
    for (const s of currentStrokes) {
      const pieces = eraseElementPartially(s, pt, eraserRadius);
      if (pieces.length !== 1 || pieces[0] !== s) changed = true;
      nextStrokes.push(...pieces);
    }
    if (changed) {
      dragRef.current.eraseDirty = true;
      strokesRef.current = nextStrokes;
      onCommitStrokes(nextStrokes, pushHistory);
    }
  }

  function hitTestSelectionHandle(pt: SketchPoint): ResizeHandleId | null {
    if (!selectionBounds || totalSelected === 0) return null;
    const pad = 6;
    const bx = selectionBounds.x - pad;
    const by = selectionBounds.y - pad;
    const bw = selectionBounds.w + pad * 2;
    const bh = selectionBounds.h + pad * 2;

    const corners: Array<{ id: ResizeHandleId; x: number; y: number }> = [
      { id: 'nw', x: bx, y: by },
      { id: 'ne', x: bx + bw, y: by },
      { id: 'sw', x: bx, y: by + bh },
      { id: 'se', x: bx + bw, y: by + bh },
    ];
    for (const h of corners) {
      if (Math.hypot(pt.x - h.x, pt.y - h.y) <= 13) return h.id;
    }

    if (bw >= 44) {
      if (Math.abs(pt.x - (bx + bw / 2)) <= 14 && Math.abs(pt.y - by) <= 10) return 'n';
      if (Math.abs(pt.x - (bx + bw / 2)) <= 14 && Math.abs(pt.y - (by + bh)) <= 10) return 's';
    }
    if (bh >= 44) {
      if (Math.abs(pt.x - bx) <= 10 && Math.abs(pt.y - (by + bh / 2)) <= 14) return 'w';
      if (Math.abs(pt.x - (bx + bw)) <= 10 && Math.abs(pt.y - (by + bh / 2)) <= 14) return 'e';
    }
    return null;
  }

  function hitTestRotateHandle(pt: SketchPoint): boolean {
    if (!onRotateSelectedGroup || !selectionBounds || totalSelected === 0) return false;
    const pad = 6;
    const rx = selectionBounds.x + selectionBounds.w / 2;
    const ry = selectionBounds.y + selectionBounds.h + pad + 26;
    return Math.hypot(pt.x - rx, pt.y - ry) <= 14;
  }

  function cursorForHandle(handle: ResizeHandleId): string {
    if (handle === 'nw' || handle === 'se') return 'nwse-resize';
    if (handle === 'ne' || handle === 'sw') return 'nesw-resize';
    if (handle === 'n' || handle === 's') return 'ns-resize';
    return 'ew-resize';
  }

  function startToolAtPoint(
    pt: SketchPoint,
    pointerId: number,
    shiftKey: boolean,
    tool: InkToolId
  ) {
    const currentStrokes = strokesRef.current;

    if (tool === 'eraser') {
      onSelectionChange(EMPTY_SELECTION);
      setEraserCursor(pt);
      dragRef.current = {
        mode: 'erase',
        pointerId,
        startPt: pt,
        lastPt: pt,
        moved: false,
        eraseDirty: false,
        strokeSnapshot: currentStrokes,
      };
      applyEraserAt(pt);
      return;
    }

    if (tool === 'select') {
      // 0a) Check Rotate Knob first!
      if (selectionBounds && totalSelected > 0 && hitTestRotateHandle(pt)) {
        const center: SketchPoint = {
          x: selectionBounds.x + selectionBounds.w / 2,
          y: selectionBounds.y + selectionBounds.h / 2,
        };
        setLiveRotateDeg(0);
        dragRef.current = {
          mode: 'rotate-group',
          pointerId,
          startPt: pt,
          lastPt: pt,
          moved: false,
          initialBox: { ...selectionBounds },
          rotateCenter: center,
          rotateStartRad: Math.atan2(pt.y - center.y, pt.x - center.x),
          strokeSnapshot: currentStrokes,
          groupSnapshot: {
            strokes: currentStrokes,
            images,
            tables,
            textBoxes,
          },
        };
        return;
      }

      // 0b) Check all 8 resize handles (4 corners + 4 side pills) for ANY selected object(s)!
      if (selectionBounds && totalSelected > 0) {
        const hitHandle = hitTestSelectionHandle(pt);
        if (hitHandle) {
          setLiveResizeBox({ ...selectionBounds });
          dragRef.current = {
            mode: 'resize-group',
            pointerId,
            startPt: pt,
            lastPt: pt,
            moved: false,
            resizeHandle: hitHandle,
            initialBox: { ...selectionBounds },
            strokeSnapshot: currentStrokes,
            groupSnapshot: {
              strokes: currentStrokes,
              images,
              tables,
              textBoxes,
            },
          };
          return;
        }
      }

      // 1) Direct click hit test (skip locked objects!): tight text first, then strokes/borders, images, tables
      const hitTb = [...textBoxes].reverse().find((tb) => {
        if (tb.locked) return false;
        const b = getBoxForTextBox(tb);
        return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
      });
      const hitStroke = [...currentStrokes].reverse().find((s) => hitTestElement(s, pt));
      const hitImg = [...images].reverse().find(
        (img) =>
          !img.locked &&
          pt.x >= img.x &&
          pt.x <= img.x + img.width &&
          pt.y >= img.y &&
          pt.y <= img.y + img.height
      );
      const hitTbl = [...tables].reverse().find((tbl) => {
        if (tbl.locked) return false;
        const b = getBoxForTable(tbl);
        return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
      });

      const clickedSelectedObj = Boolean(
        (hitTb && selection.textBoxIds.includes(hitTb.id)) ||
          (hitStroke && selection.strokeIds.includes(hitStroke.id)) ||
          (hitImg && selection.imageIds.includes(hitImg.id)) ||
          (hitTbl && selection.tableIds.includes(hitTbl.id))
      );

      // Move group when clicking an already-selected object (without Shift), OR clicking inside a multi-object group box when no unselected item is directly under cursor
      const isMultiGroupInteriorClick =
        totalSelected > 1 &&
        !hitTb &&
        !hitStroke &&
        !hitImg &&
        !hitTbl &&
        selectionBounds &&
        pt.x >= selectionBounds.x - 10 &&
        pt.x <= selectionBounds.x + selectionBounds.w + 10 &&
        pt.y >= selectionBounds.y - 10 &&
        pt.y <= selectionBounds.y + selectionBounds.h + 10;

      if ((!shiftKey && clickedSelectedObj) || isMultiGroupInteriorClick) {
        dragRef.current = {
          mode: 'move-group',
          pointerId,
          startPt: pt,
          lastPt: pt,
          moved: false,
          movedTotal: { dx: 0, dy: 0 },
        };
        return;
      }

      if (hitTb || hitStroke || hitImg || hitTbl) {
        const addMode = shiftKey;
        const nextSel: MultiSelection = addMode
          ? {
              strokeIds: [...selection.strokeIds],
              textBoxIds: [...selection.textBoxIds],
              imageIds: [...selection.imageIds],
              tableIds: [...selection.tableIds],
            }
          : { strokeIds: [], textBoxIds: [], imageIds: [], tableIds: [] };

        if (hitTb) {
          nextSel.textBoxIds = nextSel.textBoxIds.includes(hitTb.id)
            ? nextSel.textBoxIds.filter((id) => id !== hitTb.id)
            : [...nextSel.textBoxIds, hitTb.id];
        } else if (hitStroke) {
          nextSel.strokeIds = nextSel.strokeIds.includes(hitStroke.id)
            ? nextSel.strokeIds.filter((id) => id !== hitStroke.id)
            : [...nextSel.strokeIds, hitStroke.id];
        } else if (hitImg) {
          nextSel.imageIds = nextSel.imageIds.includes(hitImg.id)
            ? nextSel.imageIds.filter((id) => id !== hitImg.id)
            : [...nextSel.imageIds, hitImg.id];
        } else if (hitTbl) {
          nextSel.tableIds = nextSel.tableIds.includes(hitTbl.id)
            ? nextSel.tableIds.filter((id) => id !== hitTbl.id)
            : [...nextSel.tableIds, hitTbl.id];
        }

        onSelectionChange(nextSel);
        dragRef.current = {
          mode: 'move-group',
          pointerId,
          startPt: pt,
          lastPt: pt,
          moved: false,
          movedTotal: { dx: 0, dy: 0 },
        };
        return;
      }

      // 3) Empty area drag -> start Samsung Notes Lasso or Marquee Box multi-selection!
      if (!shiftKey) onSelectionChange(EMPTY_SELECTION);
      if (selectMode === 'lasso') {
        lassoRef.current = [pt];
        setLassoPoints([pt]);
        dragRef.current = { mode: 'lasso', pointerId, startPt: pt, lastPt: pt, moved: false };
      } else {
        const box = { x: pt.x, y: pt.y, w: 0, h: 0 };
        marqueeRef.current = box;
        setMarqueeBox(box);
        dragRef.current = { mode: 'marquee', pointerId, startPt: pt, lastPt: pt, moved: false };
      }
      return;
    }

    // Drawing tool (Pen, Highlighter, or 12 Shapes)
    onSelectionChange(EMPTY_SELECTION);
    dragRef.current = { mode: 'draw', pointerId, startPt: pt, lastPt: pt, moved: false };
    const id = crypto.randomUUID();
    const seed = Math.floor(Math.random() * 100000);

    if (tool === 'freehand' || tool === 'highlighter') {
      updateDraft({
        id,
        type: tool,
        points: [pt],
        penPreset: tool === 'freehand' ? penPreset : undefined,
        strokeColor:
          tool === 'highlighter' && strokeColor === 'auto'
            ? '#CA8A04'
            : strokeColor,
        strokeWidth,
        opacity: tool === 'highlighter' ? 0.35 : 1,
        seed,
      });
    } else {
      updateDraft({
        id,
        type: tool,
        x: pt.x,
        y: pt.y,
        width: 1,
        height: 1,
        fillColor: shapeFilled ? strokeColor : undefined,
        strokeColor,
        strokeWidth,
        opacity: 1,
        seed,
      });
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!activeTool) return;
    const pt = getPt(e);

    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.add(e.pointerId);
      const isSecondFingerOrLocked =
        activeTouchPointersRef.current.size >= 2 ||
        multiTouchLockRef.current ||
        Boolean(isMultiTouchRef?.current) ||
        performance.now() < touchCooldownUntilRef.current;

      if (isSecondFingerOrLocked || dragRef.current.mode !== null || pendingTouchRef.current !== null) {
        // 2-finger pinch/pan detected: abort any in-progress touch ink immediately!
        cancelActiveGesture(true);
        return;
      }

      e.stopPropagation();
      const pointerId = e.pointerId;
      const shiftKey = e.shiftKey;
      const tool = activeTool;
      const timer = window.setTimeout(() => {
        const pending = pendingTouchRef.current;
        if (!pending || pending.pointerId !== pointerId) return;
        pendingTouchRef.current = null;
        if (
          multiTouchLockRef.current ||
          Boolean(isMultiTouchRef?.current) ||
          activeTouchPointersRef.current.size !== 1
        ) {
          return;
        }
        startToolAtPoint(pending.pt, pending.pointerId, pending.shiftKey, pending.tool);
      }, 60);

      pendingTouchRef.current = { pointerId, pt, tool, shiftKey, timer };
      return;
    }

    // Stylus (Apple Pencil / S-Pen) or Mouse: 0ms immediate stroke start
    if (dragRef.current.mode !== null) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }
    startToolAtPoint(pt, e.pointerId, e.shiftKey, activeTool);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getPt(e);

    if (e.pointerType === 'touch') {
      if (
        multiTouchLockRef.current ||
        Boolean(isMultiTouchRef?.current) ||
        activeTouchPointersRef.current.size >= 2
      ) {
        if (dragRef.current.mode || pendingTouchRef.current) {
          cancelActiveGesture(true);
        }
        return;
      }

      const pending = pendingTouchRef.current;
      if (pending && pending.pointerId === e.pointerId) {
        if (Math.hypot(pt.x - pending.pt.x, pt.y - pending.pt.y) < 6) {
          return;
        }
        clearPendingTouch();
        startToolAtPoint(pending.pt, pending.pointerId, pending.shiftKey, pending.tool);
      }
    }

    if (activeTool === 'eraser' && e.pointerType !== 'touch') {
      setEraserCursor(pt);
    }

    const drag = dragRef.current;
    if (!drag.mode) {
      if (activeTool === 'select' && e.pointerType !== 'touch') {
        if (hitTestRotateHandle(pt)) {
          setHoverCursor('grab');
        } else {
          const handle = hitTestSelectionHandle(pt);
          if (handle) {
            setHoverCursor(cursorForHandle(handle));
          } else if (
            selectionBounds &&
            pt.x >= selectionBounds.x - 6 &&
            pt.x <= selectionBounds.x + selectionBounds.w + 6 &&
            pt.y >= selectionBounds.y - 6 &&
            pt.y <= selectionBounds.y + selectionBounds.h + 6
          ) {
            setHoverCursor('move');
          } else {
            setHoverCursor(null);
          }
        }
      }
      return;
    }
    if (drag.pointerId !== undefined && e.pointerId !== drag.pointerId) return;

    if (drag.mode === 'erase') {
      setEraserCursor(pt);
      applyEraserAt(pt);
      return;
    }

    if (
      drag.mode === 'rotate-group' &&
      drag.rotateCenter &&
      drag.rotateStartRad !== undefined &&
      drag.groupSnapshot
    ) {
      const curRad = Math.atan2(pt.y - drag.rotateCenter.y, pt.x - drag.rotateCenter.x);
      const rawDeg = ((curRad - drag.rotateStartRad) * 180) / Math.PI;
      const snappedDeg = snapAngleDeg(rawDeg, e.shiftKey);
      drag.moved = true;
      setLiveRotateDeg(snappedDeg);
      onRotateSelectedGroup?.(drag.rotateCenter, snappedDeg, drag.groupSnapshot, false);
      return;
    }

    if (drag.mode === 'resize-group' && drag.initialBox && drag.resizeHandle && drag.groupSnapshot) {
      const b = drag.initialBox;
      let left = b.x;
      let top = b.y;
      let right = b.x + b.w;
      let bottom = b.y + b.h;
      const minSize = 24;
      const h = drag.resizeHandle;
      const isCorner = h === 'nw' || h === 'ne' || h === 'sw' || h === 'se';
      const isSingleImage =
        selection.imageIds.length === 1 &&
        selection.strokeIds.length === 0 &&
        selection.tableIds.length === 0 &&
        selection.textBoxIds.length === 0;
      const lockAspect = isCorner && (isSingleImage ? !e.shiftKey : e.shiftKey);

      if (h.includes('w')) {
        left = Math.min(right - minSize, pt.x);
      }
      if (h.includes('e')) {
        right = Math.max(left + minSize, pt.x);
      }
      if (h.includes('n')) {
        top = Math.min(bottom - minSize, pt.y);
      }
      if (h.includes('s')) {
        bottom = Math.max(top + minSize, pt.y);
      }

      if (lockAspect && b.w > 0 && b.h > 0) {
        const aspect = b.h / b.w;
        const nextW = Math.max(minSize, right - left);
        const nextH = Math.max(minSize, bottom - top);
        const scaleW = nextW / b.w;
        const scaleH = nextH / b.h;
        const factor = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH;
        const lockedW = Math.max(minSize, b.w * factor);
        const lockedH = Math.max(minSize, lockedW * aspect);
        if (h.includes('w')) left = right - lockedW;
        else right = left + lockedW;
        if (h.includes('n')) top = bottom - lockedH;
        else bottom = top + lockedH;
      }

      const toBox: RectBox = {
        x: left,
        y: top,
        w: Math.max(minSize, right - left),
        h: Math.max(minSize, bottom - top),
      };
      drag.moved = true;
      setLiveResizeBox(toBox);
      onResizeSelectedGroup(b, toBox, drag.groupSnapshot, false);
      return;
    }

    if (drag.mode === 'move-group') {
      const dx = pt.x - drag.lastPt.x;
      const dy = pt.y - drag.lastPt.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      drag.lastPt = pt;
      drag.moved = true;
      drag.movedTotal = {
        dx: (drag.movedTotal?.dx ?? 0) + dx,
        dy: (drag.movedTotal?.dy ?? 0) + dy,
      };
      onMoveSelectedGroup(dx, dy, false);
      return;
    }

    if (drag.mode === 'lasso') {
      const prev = lassoRef.current[lassoRef.current.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 4) {
        lassoRef.current = [...lassoRef.current, pt];
        setLassoPoints(lassoRef.current);
      }
      return;
    }

    if (drag.mode === 'marquee') {
      const box: RectBox = {
        x: Math.min(drag.startPt.x, pt.x),
        y: Math.min(drag.startPt.y, pt.y),
        w: Math.abs(pt.x - drag.startPt.x),
        h: Math.abs(pt.y - drag.startPt.y),
      };
      marqueeRef.current = box;
      setMarqueeBox(box);
      return;
    }

    const activeDraft = draftRef.current;
    if (drag.mode === 'draw' && activeDraft) {
      if ('points' in activeDraft) {
        // Hold Shift for razor-straight pen/highlighter line!
        if (e.shiftKey) {
          updateDraft({
            ...activeDraft,
            points: [drag.startPt, pt],
          });
        } else {
          const stabilized = stabilizeIncomingPoint(
            activeDraft.points,
            pt,
            stabilizer
          );
          const prev = activeDraft.points[activeDraft.points.length - 1];
          if (!prev || Math.hypot(stabilized.x - prev.x, stabilized.y - prev.y) >= 2) {
            updateDraft({
              ...activeDraft,
              points: [...activeDraft.points, stabilized],
            });
          }
        }
      } else if (!('text' in activeDraft)) {
        let nextW = pt.x - drag.startPt.x;
        let nextH = pt.y - drag.startPt.y;
        // Shift constrains square/circle/45deg straight shapes
        if (e.shiftKey) {
          const maxDim = Math.max(Math.abs(nextW), Math.abs(nextH));
          nextW = nextW >= 0 ? maxDim : -maxDim;
          nextH = nextH >= 0 ? maxDim : -maxDim;
        }
        updateDraft({
          ...activeDraft,
          width: nextW,
          height: nextH,
        });
      }

      if (onExpandHeight && pt.y > height - 140) {
        onExpandHeight(pt.y + 280);
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.delete(e.pointerId);
      if (multiTouchLockRef.current || Boolean(isMultiTouchRef?.current)) {
        cancelActiveGesture(false);
        if (activeTouchPointersRef.current.size === 0 && !isMultiTouchRef?.current) {
          multiTouchLockRef.current = false;
          touchCooldownUntilRef.current = performance.now() + 150;
        }
        return;
      }

      const pending = pendingTouchRef.current;
      if (pending && pending.pointerId === e.pointerId) {
        clearPendingTouch();
        // Deliberate quick single-finger tap: allow dot/erase/select, skip 1x1 accidental shapes
        if (
          pending.tool === 'freehand' ||
          pending.tool === 'highlighter' ||
          pending.tool === 'eraser' ||
          pending.tool === 'select'
        ) {
          startToolAtPoint(pending.pt, pending.pointerId, pending.shiftKey, pending.tool);
        } else {
          return;
        }
      }
    }

    const drag = dragRef.current;
    if (drag.pointerId !== undefined && e.pointerId !== drag.pointerId) return;

    if (drag.mode === 'draw' && draftRef.current) {
      let committed = draftRef.current;
      const isMicroShapeTap =
        !('points' in committed) &&
        !('text' in committed) &&
        Math.abs(committed.width) < 3 &&
        Math.abs(committed.height) < 3;
      if (!isMicroShapeTap) {
        if ('points' in committed && committed.points.length >= 4) {
          committed = {
            ...committed,
            points: finalizeSmoothedPoints(committed.points, stabilizer),
          };
        }
        onCommitStrokes([...strokesRef.current, committed], true);
      }
      updateDraft(null);
    } else if (drag.mode === 'move-group' && drag.moved) {
      onMoveSelectedGroup(0, 0, true);
    } else if (drag.mode === 'resize-group' && drag.moved && drag.initialBox && drag.groupSnapshot) {
      onResizeSelectedGroup(drag.initialBox, drag.initialBox, drag.groupSnapshot, true);
    } else if (drag.mode === 'rotate-group' && drag.moved && drag.rotateCenter && drag.groupSnapshot) {
      onRotateSelectedGroup?.(drag.rotateCenter, 0, drag.groupSnapshot, true);
    } else if (drag.mode === 'lasso') {
      const poly = lassoRef.current;
      if (poly.length >= 3) {
        onSelectionChange({
          strokeIds: strokesRef.current
            .filter((s) => elementIntersectsLasso(s, poly))
            .map((s) => s.id),
          textBoxIds: textBoxes
            .filter((tb) => !tb.locked && boxInsideLasso(getBoxForTextBox(tb), poly))
            .map((tb) => tb.id),
          imageIds: images
            .filter(
              (img) =>
                !img.locked &&
                boxInsideLasso(
                  { x: img.x, y: img.y, w: img.width, h: img.height },
                  poly
                )
            )
            .map((img) => img.id),
          tableIds: tables
            .filter((tbl) => !tbl.locked && boxInsideLasso(getBoxForTable(tbl), poly))
            .map((tbl) => tbl.id),
        });
      }
      lassoRef.current = [];
      setLassoPoints([]);
    } else if (drag.mode === 'marquee') {
      const box = marqueeRef.current;
      if (box && (box.w > 6 || box.h > 6)) {
        onSelectionChange({
          strokeIds: strokesRef.current
            .filter((s) => rectsIntersect(getElementBounds(s), box))
            .map((s) => s.id),
          textBoxIds: textBoxes
            .filter((tb) => !tb.locked && rectsIntersect(getBoxForTextBox(tb), box))
            .map((tb) => tb.id),
          imageIds: images
            .filter(
              (img) =>
                !img.locked &&
                rectsIntersect(
                  { x: img.x, y: img.y, w: img.width, h: img.height },
                  box
                )
            )
            .map((img) => img.id),
          tableIds: tables
            .filter((tbl) => !tbl.locked && rectsIntersect(getBoxForTable(tbl), box))
            .map((tbl) => tbl.id),
        });
      }
      marqueeRef.current = null;
      setMarqueeBox(null);
    }

    if (e.pointerType === 'touch') {
      setEraserCursor(null);
    }
    setLiveResizeBox(null);
    setLiveRotateDeg(null);

    dragRef.current = {
      mode: null,
      startPt: { x: 0, y: 0 },
      lastPt: { x: 0, y: 0 },
      moved: false,
    };
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch') {
      activeTouchPointersRef.current.delete(e.pointerId);
      if (activeTouchPointersRef.current.size === 0 && !isMultiTouchRef?.current) {
        multiTouchLockRef.current = false;
        touchCooldownUntilRef.current = performance.now() + 150;
      }
    }
    cancelActiveGesture(false);
  }

  const isDrawingActive = activeTool !== null;

  // Quick helper to keep translateElement imported cleanly if used externally
  void translateElement;
  void scaleElementInBox;

  return (
    <>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        aria-label="Lapisan coretan dan diagram di atas catatan"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          setEraserCursor(null);
          setHoverCursor(null);
        }}
        style={{
          width: `${width}px`,
          height: `${height}px`,
          touchAction: isDrawingActive ? 'none' : 'auto',
          cursor: activeTool === 'select' && hoverCursor ? hoverCursor : undefined,
        }}
        className={`absolute inset-0 z-[35] block select-none ${
          isDrawingActive
            ? activeTool === 'select'
              ? selectionBounds
                ? 'pointer-events-auto cursor-move'
                : 'pointer-events-auto cursor-crosshair'
              : activeTool === 'eraser'
                ? 'pointer-events-auto cursor-none'
                : 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-none'
        }`}
      />

      {/* Live Dimension / Angle Readout Pill While Transforming */}
      {activeTool === 'select' && (liveResizeBox || (liveRotateDeg !== null && selectionBounds)) && (
        <div
          data-print-hide="true"
          style={{
            left: `${Math.max(
              24,
              Math.min(
                (liveResizeBox ?? selectionBounds)!.x + (liveResizeBox ?? selectionBounds)!.w / 2,
                width - 48
              )
            )}px`,
            top: `${Math.min(
              height - 28,
              (liveResizeBox ?? selectionBounds)!.y + (liveResizeBox ?? selectionBounds)!.h + 46
            )}px`,
          }}
          className="pointer-events-none absolute z-40 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-semibold tabular-nums shadow-sm whitespace-nowrap"
        >
          {liveRotateDeg !== null
            ? `${liveRotateDeg}°`
            : `${Math.round(liveResizeBox!.w)} × ${Math.round(liveResizeBox!.h)}`}
        </div>
      )}

      {/* Floating Multi-Selection Action Pill */}
      {activeTool === 'select' && selectionBounds && totalSelected > 0 && (
        <div
          role="toolbar"
          aria-label="Aksi objek terpilih"
          style={{
            left: `${Math.max(12, Math.min(selectionBounds.x, Math.max(12, width - 290)))}px`,
            top: `${Math.max(8, selectionBounds.y - 50)}px`,
          }}
          className="absolute z-40 pointer-events-auto rounded-[11px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] px-2 py-1 flex items-center gap-1"
        >
          <span className="text-xs font-semibold text-[var(--text-secondary)] px-1.5 tabular-nums">
            {totalSelected} objek
          </span>

          {selection.strokeIds.length > 0 && (
            <button
              type="button"
              onClick={() => onRecolorSelection(strokeColor)}
              data-tip="Terapkan warna tinta aktif ke objek terpilih"
              className="h-7 px-2 rounded-[7px] text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
            >
              Warnai
            </button>
          )}

          <button
            type="button"
            onClick={onDuplicateSelection}
            aria-label="Duplikat objek terpilih"
            data-tip="Duplikat semua yang dipilih (Ctrl+D)"
            className="h-7 px-2 rounded-[7px] inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <CopyIcon size={13} />
            <span>Duplikat</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelection}
            aria-label="Hapus objek terpilih"
            data-tip="Hapus semua yang dipilih (Del)"
            className="h-7 px-2 rounded-[7px] inline-flex items-center gap-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
          >
            <TrashIcon size={13} />
            <span>Hapus</span>
          </button>
        </div>
      )}
    </>
  );
}
