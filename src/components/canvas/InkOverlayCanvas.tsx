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
  onResizeSelectedGroup: (fromBox: RectBox, toBox: RectBox, snapshot: SketchElement[], commitHistory: boolean) => void;
  onDuplicateSelection: () => void;
  onDeleteSelection: () => void;
  onRecolorSelection: (color: string) => void;
  onLiveStroke?: (stroke: SketchElement | null) => void;
  onExpandHeight?: (neededY: number) => void;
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
  onDuplicateSelection,
  onDeleteSelection,
  onRecolorSelection,
  onLiveStroke,
  onExpandHeight,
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

  const updateDraft = useCallback(
    (next: SketchElement | null) => {
      draftRef.current = next;
      setDraft(next);
      onLiveStroke?.(next);
    },
    [onLiveStroke]
  );

  const dragRef = useRef<{
    mode: 'draw' | 'move-group' | 'resize-group' | 'lasso' | 'marquee' | 'erase' | null;
    startPt: SketchPoint;
    lastPt: SketchPoint;
    moved: boolean;
    resizeHandle?: 'nw' | 'ne' | 'sw' | 'se';
    initialBox?: RectBox;
    strokeSnapshot?: SketchElement[];
  }>({ mode: null, startPt: { x: 0, y: 0 }, lastPt: { x: 0, y: 0 }, moved: false });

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

    // Draw individual subtle highlight for multi-selected strokes & unified group box
    if (activeTool === 'select' && selectionBounds) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = theme === 'dark' ? 'rgba(240,168,48,0.08)' : 'rgba(154,84,0,0.06)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(
        selectionBounds.x - 8,
        selectionBounds.y - 8,
        selectionBounds.w + 16,
        selectionBounds.h + 16
      );
      ctx.strokeRect(
        selectionBounds.x - 8,
        selectionBounds.y - 8,
        selectionBounds.w + 16,
        selectionBounds.h + 16
      );
      // Draw 4 interactive resize corner handles
      ctx.setLineDash([]);
      ctx.fillStyle = theme === 'dark' ? '#141416' : '#FFFFFF';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      const corners = [
        [selectionBounds.x - 8, selectionBounds.y - 8],
        [selectionBounds.x + selectionBounds.w + 8, selectionBounds.y - 8],
        [selectionBounds.x - 8, selectionBounds.y + selectionBounds.h + 8],
        [selectionBounds.x + selectionBounds.w + 8, selectionBounds.y + selectionBounds.h + 8],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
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
    remoteLiveStrokes,
    renderStyle,
    selectionBounds,
    strokes,
    theme,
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
    if (eraserMode === 'stroke') {
      const remaining = strokes.filter(
        (s) => !hitTestElement(s, pt, Math.max(12, eraserRadius))
      );
      if (remaining.length !== strokes.length) {
        onCommitStrokes(remaining, true);
      }
      return;
    }

    // Partial (area) vector eraser: splits freehand strokes cleanly around eraser radius
    let changed = false;
    const nextStrokes: SketchElement[] = [];
    for (const s of strokes) {
      const pieces = eraseElementPartially(s, pt, eraserRadius);
      if (pieces.length !== 1 || pieces[0] !== s) changed = true;
      nextStrokes.push(...pieces);
    }
    if (changed) {
      onCommitStrokes(nextStrokes, true);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!activeTool) return;
    e.stopPropagation();
    const pt = getPt(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }

    if (activeTool === 'eraser') {
      onSelectionChange(EMPTY_SELECTION);
      setEraserCursor(pt);
      dragRef.current = { mode: 'erase', startPt: pt, lastPt: pt, moved: false };
      applyEraserAt(pt);
      return;
    }

    if (activeTool === 'select') {
      // 0) Check 4 corner resize handles of current selection box
      if (selectionBounds && selection.strokeIds.length > 0) {
        const handles: Array<{ id: 'nw' | 'ne' | 'sw' | 'se'; x: number; y: number }> = [
          { id: 'nw', x: selectionBounds.x - 8, y: selectionBounds.y - 8 },
          { id: 'ne', x: selectionBounds.x + selectionBounds.w + 8, y: selectionBounds.y - 8 },
          { id: 'sw', x: selectionBounds.x - 8, y: selectionBounds.y + selectionBounds.h + 8 },
          { id: 'se', x: selectionBounds.x + selectionBounds.w + 8, y: selectionBounds.y + selectionBounds.h + 8 },
        ];
        const hitHandle = handles.find((h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= 14);
        if (hitHandle) {
          dragRef.current = {
            mode: 'resize-group',
            startPt: pt,
            lastPt: pt,
            moved: false,
            resizeHandle: hitHandle.id,
            initialBox: { ...selectionBounds },
            strokeSnapshot: strokes,
          };
          return;
        }
      }

      // 1) Direct click hit test: tight text first, then strokes/borders, images, tables
      const hitTb = [...textBoxes].reverse().find((tb) => {
        const b = getBoxForTextBox(tb);
        return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
      });
      const hitStroke = [...strokes].reverse().find((s) => hitTestElement(s, pt));
      const hitImg = [...images].reverse().find(
        (img) =>
          pt.x >= img.x &&
          pt.x <= img.x + img.width &&
          pt.y >= img.y &&
          pt.y <= img.y + img.height
      );
      const hitTbl = [...tables].reverse().find((tbl) => {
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

      if ((!e.shiftKey && clickedSelectedObj) || isMultiGroupInteriorClick) {
        dragRef.current = { mode: 'move-group', startPt: pt, lastPt: pt, moved: false };
        return;
      }

      if (hitTb || hitStroke || hitImg || hitTbl) {
        const addMode = e.shiftKey;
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
        dragRef.current = { mode: 'move-group', startPt: pt, lastPt: pt, moved: false };
        return;
      }

      // 3) Empty area drag -> start Samsung Notes Lasso or Marquee Box multi-selection!
      if (!e.shiftKey) onSelectionChange(EMPTY_SELECTION);
      if (selectMode === 'lasso') {
        lassoRef.current = [pt];
        setLassoPoints([pt]);
        dragRef.current = { mode: 'lasso', startPt: pt, lastPt: pt, moved: false };
      } else {
        const box = { x: pt.x, y: pt.y, w: 0, h: 0 };
        marqueeRef.current = box;
        setMarqueeBox(box);
        dragRef.current = { mode: 'marquee', startPt: pt, lastPt: pt, moved: false };
      }
      return;
    }

    // Drawing tool (Pen, Highlighter, or 12 Shapes)
    onSelectionChange(EMPTY_SELECTION);
    dragRef.current = { mode: 'draw', startPt: pt, lastPt: pt, moved: false };
    const id = crypto.randomUUID();
    const seed = Math.floor(Math.random() * 100000);

    if (activeTool === 'freehand' || activeTool === 'highlighter') {
      updateDraft({
        id,
        type: activeTool,
        points: [pt],
        penPreset: activeTool === 'freehand' ? penPreset : undefined,
        strokeColor:
          activeTool === 'highlighter' && strokeColor === 'auto'
            ? '#CA8A04'
            : strokeColor,
        strokeWidth,
        opacity: activeTool === 'highlighter' ? 0.35 : 1,
        seed,
      });
    } else {
      updateDraft({
        id,
        type: activeTool,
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

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getPt(e);
    if (activeTool === 'eraser') {
      setEraserCursor(pt);
    }

    const drag = dragRef.current;
    if (!drag.mode) return;

    if (drag.mode === 'erase') {
      applyEraserAt(pt);
      return;
    }

    if (drag.mode === 'resize-group' && drag.initialBox && drag.resizeHandle && drag.strokeSnapshot) {
      const b = drag.initialBox;
      let left = b.x;
      let top = b.y;
      let right = b.x + b.w;
      let bottom = b.y + b.h;
      const minSize = 20;

      if (drag.resizeHandle === 'nw' || drag.resizeHandle === 'sw') {
        left = Math.min(right - minSize, pt.x);
      }
      if (drag.resizeHandle === 'ne' || drag.resizeHandle === 'se') {
        right = Math.max(left + minSize, pt.x);
      }
      if (drag.resizeHandle === 'nw' || drag.resizeHandle === 'ne') {
        top = Math.min(bottom - minSize, pt.y);
      }
      if (drag.resizeHandle === 'sw' || drag.resizeHandle === 'se') {
        bottom = Math.max(top + minSize, pt.y);
      }

      const toBox: RectBox = {
        x: left,
        y: top,
        w: Math.max(minSize, right - left),
        h: Math.max(minSize, bottom - top),
      };
      drag.moved = true;
      onResizeSelectedGroup(b, toBox, drag.strokeSnapshot, false);
      return;
    }

    if (drag.mode === 'move-group') {
      const dx = pt.x - drag.lastPt.x;
      const dy = pt.y - drag.lastPt.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      drag.lastPt = pt;
      drag.moved = true;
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

  function handlePointerUp() {
    const drag = dragRef.current;

    if (drag.mode === 'draw' && draftRef.current) {
      let committed = draftRef.current;
      if ('points' in committed && committed.points.length >= 4) {
        committed = {
          ...committed,
          points: finalizeSmoothedPoints(committed.points, stabilizer),
        };
      }
      onCommitStrokes([...strokes, committed], true);
      updateDraft(null);
    } else if (drag.mode === 'move-group' && drag.moved) {
      onMoveSelectedGroup(0, 0, true);
    } else if (drag.mode === 'resize-group' && drag.moved && drag.initialBox && drag.strokeSnapshot) {
      onResizeSelectedGroup(drag.initialBox, drag.initialBox, drag.strokeSnapshot, true);
    } else if (drag.mode === 'lasso') {
      const poly = lassoRef.current;
      if (poly.length >= 3) {
        onSelectionChange({
          strokeIds: strokes
            .filter((s) => elementIntersectsLasso(s, poly))
            .map((s) => s.id),
          textBoxIds: textBoxes
            .filter((tb) => boxInsideLasso(getBoxForTextBox(tb), poly))
            .map((tb) => tb.id),
          imageIds: images
            .filter((img) =>
              boxInsideLasso(
                { x: img.x, y: img.y, w: img.width, h: img.height },
                poly
              )
            )
            .map((img) => img.id),
          tableIds: tables
            .filter((tbl) => boxInsideLasso(getBoxForTable(tbl), poly))
            .map((tbl) => tbl.id),
        });
      }
      lassoRef.current = [];
      setLassoPoints([]);
    } else if (drag.mode === 'marquee') {
      const box = marqueeRef.current;
      if (box && (box.w > 6 || box.h > 6)) {
        onSelectionChange({
          strokeIds: strokes
            .filter((s) => rectsIntersect(getElementBounds(s), box))
            .map((s) => s.id),
          textBoxIds: textBoxes
            .filter((tb) => rectsIntersect(getBoxForTextBox(tb), box))
            .map((tb) => tb.id),
          imageIds: images
            .filter((img) =>
              rectsIntersect(
                { x: img.x, y: img.y, w: img.width, h: img.height },
                box
              )
            )
            .map((img) => img.id),
          tableIds: tables
            .filter((tbl) => rectsIntersect(getBoxForTable(tbl), box))
            .map((tbl) => tbl.id),
        });
      }
      marqueeRef.current = null;
      setMarqueeBox(null);
    }

    dragRef.current = {
      mode: null,
      startPt: { x: 0, y: 0 },
      lastPt: { x: 0, y: 0 },
      moved: false,
    };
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
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setEraserCursor(null)}
        style={{
          width: `${width}px`,
          height: `${height}px`,
          touchAction: isDrawingActive ? 'none' : 'auto',
        }}
        className={`absolute inset-0 z-30 block select-none ${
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

      {/* Samsung Notes Floating Multi-Selection Action Pill */}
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
              title="Terapkan warna tinta aktif ke coretan terpilih"
              className="h-7 px-2 rounded-[7px] text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
            >
              Warnai
            </button>
          )}

          <button
            type="button"
            onClick={onDuplicateSelection}
            aria-label="Duplikat objek terpilih"
            title="Duplikat semua yang dipilih"
            className="h-7 px-2 rounded-[7px] inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <CopyIcon size={13} />
            <span>Duplikat</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSelection}
            aria-label="Hapus objek terpilih"
            title="Hapus semua yang dipilih (Delete)"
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
