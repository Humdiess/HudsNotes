import type rough from 'roughjs';
import type {
  CanvasTextBox,
  SketchElement,
  SketchFreehandElement,
  SketchPoint,
  SketchRenderStyle,
  StabilizerLevel,
} from '@/types/note';

export interface ColorSwatch {
  id: string;
  label: string;
  light: string;
  dark: string;
}

export const QUICK_INK_COLORS: ColorSwatch[] = [
  { id: 'auto', label: 'Tinta utama', light: '#1C1C1E', dark: '#F5F5F7' },
  { id: '#D97706', label: 'Amber', light: '#D97706', dark: '#F59E0B' },
  { id: '#2563EB', label: 'Biru tinta', light: '#2563EB', dark: '#60A5FA' },
  { id: '#DC2626', label: 'Merah bata', light: '#DC2626', dark: '#F87171' },
  { id: '#16A34A', label: 'Hijau daun', light: '#16A34A', dark: '#4ADE80' },
  { id: '#7C3AED', label: 'Ungu', light: '#7C3AED', dark: '#C084FC' },
];

export const FULL_INK_PALETTE: ColorSwatch[] = [
  // Neutrals & warm earth
  { id: 'auto', label: 'Tinta utama', light: '#1C1C1E', dark: '#F5F5F7' },
  { id: '#52525B', label: 'Abu grafit', light: '#52525B', dark: '#A1A1AA' },
  { id: '#92400E', label: 'Coklat kopi', light: '#92400E', dark: '#D97706' },
  { id: '#78716C', label: 'Batu hangat', light: '#78716C', dark: '#D6D3D1' },
  // Reds & Oranges
  { id: '#B91C1C', label: 'Merah marun', light: '#B91C1C', dark: '#FCA5A5' },
  { id: '#DC2626', label: 'Merah bata', light: '#DC2626', dark: '#F87171' },
  { id: '#EA580C', label: 'Oranye', light: '#EA580C', dark: '#FB923C' },
  { id: '#D97706', label: 'Amber', light: '#D97706', dark: '#F59E0B' },
  // Yellows & Greens
  { id: '#CA8A04', label: 'Kuning stabilo', light: '#CA8A04', dark: '#FACC15' },
  { id: '#65A30D', label: 'Hijau limau', light: '#65A30D', dark: '#A3E635' },
  { id: '#16A34A', label: 'Hijau daun', light: '#16A34A', dark: '#4ADE80' },
  { id: '#0D9488', label: 'Teal', light: '#0D9488', dark: '#2DD4BF' },
  // Blues
  { id: '#0891B2', label: 'Cyan', light: '#0891B2', dark: '#22D3EE' },
  { id: '#0284C7', label: 'Biru langit', light: '#0284C7', dark: '#38BDF8' },
  { id: '#2563EB', label: 'Biru tinta', light: '#2563EB', dark: '#60A5FA' },
  { id: '#1D4ED8', label: 'Biru navy', light: '#1D4ED8', dark: '#93C5FD' },
  // Purples & Pinks
  { id: '#4F46E5', label: 'Indigo', light: '#4F46E5', dark: '#818CF8' },
  { id: '#7C3AED', label: 'Ungu', light: '#7C3AED', dark: '#C084FC' },
  { id: '#9333EA', label: 'Violet', light: '#9333EA', dark: '#D8B4FE' },
  { id: '#C026D3', label: 'Fuchsia', light: '#C026D3', dark: '#E879F9' },
  { id: '#DB2777', label: 'Pink cerah', light: '#DB2777', dark: '#F472B6' },
  { id: '#E11D48', label: 'Rose', light: '#E11D48', dark: '#FB7185' },
  // Soft highlight pastels
  { id: '#FDE047', label: 'Kuning lembut', light: '#EAB308', dark: '#FEF08A' },
  { id: '#6EE7B7', label: 'Mint lembut', light: '#10B981', dark: '#6EE7B7' },
];

export function resolveInkColor(color: string, theme: 'light' | 'dark'): string {
  const match = FULL_INK_PALETTE.find((s) => s.id === color);
  if (match) return theme === 'dark' ? match.dark : match.light;
  if (color === 'auto') return theme === 'dark' ? '#F5F5F7' : '#1C1C1E';
  return color;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvasCtx) {
    measureCanvasCtx = document.createElement('canvas').getContext('2d');
  }
  return measureCanvasCtx;
}

/**
 * Tight bounding box around the ACTUAL rendered characters of a floating text box
 * so clicking empty box space to the right of a short label ("J", "k") does NOT select it.
 */
export function getTextBoxTightBounds(tb: CanvasTextBox): RectBox {
  const rawText = tb.text ?? '';
  const fontSize = tb.fontSize || 19;
  const lineH = fontSize * 1.4;
  const maxInnerW = Math.max(24, tb.width - 12);

  if (!rawText.trim()) {
    return { x: tb.x, y: tb.y, w: Math.min(tb.width, 84), h: Math.ceil(lineH + 8) };
  }

  const ctx = getMeasureCtx();
  const fam =
    tb.fontFamily === 'comic'
      ? '"Comic Neue", "Comic Sans MS", "Comic Sans", cursive'
      : '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", sans-serif';
  if (ctx) {
    ctx.font = `${tb.fontFamily === 'comic' ? '700' : '400'} ${fontSize}px ${fam}`;
  }

  const paragraphs = rawText.split('\n');
  let maxLineW = 0;
  let totalLines = 0;

  for (const para of paragraphs) {
    if (!para) {
      totalLines += 1;
      continue;
    }
    const measuredW = ctx ? ctx.measureText(para).width : para.length * fontSize * 0.58;
    if (measuredW <= maxInnerW) {
      totalLines += 1;
      if (measuredW > maxLineW) maxLineW = measuredW;
    } else {
      const wrapped = Math.max(1, Math.ceil(measuredW / maxInnerW));
      totalLines += wrapped;
      maxLineW = maxInnerW;
    }
  }

  const tightW = Math.min(tb.width, Math.max(22, Math.ceil(maxLineW) + 14));
  const tightH = Math.max(Math.ceil(lineH + 6), Math.ceil(totalLines * lineH + 8));
  return { x: tb.x, y: tb.y, w: tightW, h: tightH };
}

function distPointToSegment(pt: SketchPoint, a: SketchPoint, b: SketchPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
}

function distPointToPolyline(pt: SketchPoint, pts: SketchPoint[], closed: boolean): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y);
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distPointToSegment(pt, pts[i], pts[i + 1]);
    if (d < minD) minD = d;
  }
  if (closed && pts.length >= 3) {
    const d = distPointToSegment(pt, pts[pts.length - 1], pts[0]);
    if (d < minD) minD = d;
  }
  return minD;
}

function buildEllipsePolygon(x: number, y: number, w: number, h: number): SketchPoint[] {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.max(4, Math.abs(w) / 2);
  const ry = Math.max(4, Math.abs(h) / 2);
  const pts: SketchPoint[] = [];
  const steps = 32;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function buildHeartPolygon(x: number, y: number, w: number, h: number): SketchPoint[] {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const aw = Math.max(10, Math.abs(w));
  const ah = Math.max(10, Math.abs(h));
  const cx = left + aw / 2;
  return [
    { x: cx, y: top + ah },
    { x: left + aw * 0.14, y: top + ah * 0.66 },
    { x: left, y: top + ah * 0.34 },
    { x: left + aw * 0.25, y: top + ah * 0.12 },
    { x: cx, y: top + ah * 0.32 },
    { x: left + aw * 0.75, y: top + ah * 0.12 },
    { x: left + aw, y: top + ah * 0.34 },
    { x: left + aw * 0.86, y: top + ah * 0.66 },
  ];
}

function buildCalloutPolygon(x: number, y: number, w: number, h: number): SketchPoint[] {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const aw = Math.max(24, Math.abs(w));
  const ah = Math.max(24, Math.abs(h));
  const bodyH = ah * 0.78;
  return [
    { x: left, y: top },
    { x: left + aw, y: top },
    { x: left + aw, y: top + bodyH },
    { x: left + aw * 0.42, y: top + bodyH },
    { x: left + aw * 0.24, y: top + ah },
    { x: left + aw * 0.26, y: top + bodyH },
    { x: left, y: top + bodyH },
  ];
}

export function normalizeAngleDeg(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  const rounded = Math.round(a);
  if (rounded === -180) return 180;
  return rounded === 0 ? 0 : rounded;
}

export function snapAngleDeg(rawDeg: number, shiftKey: boolean): number {
  const norm = normalizeAngleDeg(rawDeg);
  if (shiftKey) {
    return normalizeAngleDeg(Math.round(norm / 15) * 15);
  }
  for (const c of [-180, -90, 0, 90, 180]) {
    if (Math.abs(norm - c) <= 3) return c === -180 ? 180 : c;
  }
  return norm;
}

export function rotatePointAround(
  pt: SketchPoint,
  center: SketchPoint,
  deg: number
): SketchPoint {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export function rotateElementAroundCenter(
  el: SketchElement,
  center: SketchPoint,
  deltaDeg: number
): SketchElement {
  if ('points' in el) {
    return {
      ...el,
      points: el.points.map((p) => rotatePointAround(p, center, deltaDeg)),
    };
  }
  if ('text' in el) {
    const nextPt = rotatePointAround({ x: el.x, y: el.y }, center, deltaDeg);
    return { ...el, x: nextPt.x, y: nextPt.y };
  }
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const nextCenter = rotatePointAround({ x: cx, y: cy }, center, deltaDeg);
  return {
    ...el,
    x: nextCenter.x - el.width / 2,
    y: nextCenter.y - el.height / 2,
    rotation: normalizeAngleDeg((el.rotation ?? 0) + deltaDeg),
  };
}

export function getElementBounds(el: SketchElement): RectBox {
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
    return {
      x: minX,
      y: minY,
      w: Math.max(8, maxX - minX),
      h: Math.max(8, maxY - minY),
    };
  }
  if ('text' in el) {
    const lines = el.text.split('\n');
    const maxChars = Math.max(...lines.map((l) => l.length), 1);
    return {
      x: el.x,
      y: el.y - el.fontSize,
      w: Math.max(40, maxChars * el.fontSize * 0.6),
      h: Math.max(el.fontSize * 1.3, lines.length * el.fontSize * 1.35),
    };
  }
  const baseLeft = Math.min(el.x, el.x + el.width);
  const baseTop = Math.min(el.y, el.y + el.height);
  const baseW = Math.max(8, Math.abs(el.width));
  const baseH = Math.max(8, Math.abs(el.height));
  const rot = el.rotation ?? 0;
  if (!rot) {
    return { x: baseLeft, y: baseTop, w: baseW, h: baseH };
  }
  const center = { x: baseLeft + baseW / 2, y: baseTop + baseH / 2 };
  const corners = [
    rotatePointAround({ x: baseLeft, y: baseTop }, center, rot),
    rotatePointAround({ x: baseLeft + baseW, y: baseTop }, center, rot),
    rotatePointAround({ x: baseLeft + baseW, y: baseTop + baseH }, center, rot),
    rotatePointAround({ x: baseLeft, y: baseTop + baseH }, center, rot),
  ];
  const minX = Math.min(...corners.map((c) => c.x));
  const maxX = Math.max(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  const maxY = Math.max(...corners.map((c) => c.y));
  return {
    x: minX,
    y: minY,
    w: Math.max(8, maxX - minX),
    h: Math.max(8, maxY - minY),
  };
}

export function rectsIntersect(a: RectBox, b: RectBox): boolean {
  return (
    a.x <= b.x + b.w &&
    a.x + a.w >= b.x &&
    a.y <= b.y + b.h &&
    a.y + a.h >= b.y
  );
}

export function pointInPolygon(pt: SketchPoint, polygon: SketchPoint[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersects =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function boxInsideLasso(box: RectBox, lasso: SketchPoint[]): boolean {
  const center: SketchPoint = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  if (pointInPolygon(center, lasso)) return true;
  const corners: SketchPoint[] = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x, y: box.y + box.h },
    { x: box.x + box.w, y: box.y + box.h },
  ];
  return corners.some((c) => pointInPolygon(c, lasso));
}

export function elementIntersectsLasso(el: SketchElement, lasso: SketchPoint[]): boolean {
  if (lasso.length < 3) return false;
  if ('points' in el) {
    // Sample points along the stroke so long curves get caught accurately
    const step = Math.max(1, Math.floor(el.points.length / 24));
    for (let i = 0; i < el.points.length; i += step) {
      if (pointInPolygon(el.points[i], lasso)) return true;
    }
    return false;
  }
  return boxInsideLasso(getElementBounds(el), lasso);
}

export function hitTestElement(el: SketchElement, pt: SketchPoint, pad = 10): boolean {
  if ('points' in el) {
    const threshold = Math.max(pad, el.strokeWidth * 1.4 + 4);
    if (el.points.length === 1) {
      return Math.hypot(el.points[0].x - pt.x, el.points[0].y - pt.y) <= threshold;
    }
    return distPointToPolyline(pt, el.points, false) <= threshold;
  }

  if ('text' in el) {
    const b = getElementBounds(el);
    return (
      pt.x >= b.x - 4 &&
      pt.x <= b.x + b.w + 4 &&
      pt.y >= b.y - 4 &&
      pt.y <= b.y + b.h + 4
    );
  }

  const threshold = Math.max(pad, el.strokeWidth / 2 + 6);
  const shapeCenter = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  const testPt = el.rotation ? rotatePointAround(pt, shapeCenter, -el.rotation) : pt;

  // Lines & arrows: hit only near the stroke segment itself
  if (
    el.type === 'line' ||
    el.type === 'dashedLine' ||
    el.type === 'arrow' ||
    el.type === 'doubleArrow'
  ) {
    return (
      distPointToSegment(
        testPt,
        { x: el.x, y: el.y },
        { x: el.x + el.width, y: el.y + el.height }
      ) <= threshold
    );
  }

  const b: RectBox = {
    x: Math.min(el.x, el.x + el.width),
    y: Math.min(el.y, el.y + el.height),
    w: Math.max(8, Math.abs(el.width)),
    h: Math.max(8, Math.abs(el.height)),
  };
  // Fast bounding-box reject
  if (
    testPt.x < b.x - threshold ||
    testPt.x > b.x + b.w + threshold ||
    testPt.y < b.y - threshold ||
    testPt.y > b.y + b.h + threshold
  ) {
    return false;
  }

  let outline: SketchPoint[];
  switch (el.type) {
    case 'rect':
    case 'roundedRect':
      outline = [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ];
      break;
    case 'ellipse':
      outline = buildEllipsePolygon(el.x, el.y, el.width, el.height);
      break;
    case 'triangle':
      outline = [
        { x: b.x + b.w / 2, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ];
      break;
    case 'diamond':
      outline = [
        { x: b.x + b.w / 2, y: b.y },
        { x: b.x + b.w, y: b.y + b.h / 2 },
        { x: b.x + b.w / 2, y: b.y + b.h },
        { x: b.x, y: b.y + b.h / 2 },
      ];
      break;
    case 'star':
      outline = buildStarPoints(el.x, el.y, el.width, el.height).map(([x, y]) => ({ x, y }));
      break;
    case 'heart':
      outline = buildHeartPolygon(el.x, el.y, el.width, el.height);
      break;
    case 'callout':
      outline = buildCalloutPolygon(el.x, el.y, el.width, el.height);
      break;
    default:
      outline = [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ];
  }

  // Hollow (unfilled) shapes: ONLY hit on the border outline; interior clicks pass through!
  if (!el.fillColor) {
    return distPointToPolyline(testPt, outline, true) <= threshold;
  }

  // Filled shapes: border OR interior
  return (
    distPointToPolyline(testPt, outline, true) <= threshold ||
    pointInPolygon(testPt, outline)
  );
}

export function translateElement(el: SketchElement, dx: number, dy: number): SketchElement {
  if ('points' in el) {
    return {
      ...el,
      points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    };
  }
  return { ...el, x: el.x + dx, y: el.y + dy };
}

export function scaleElementInBox(
  el: SketchElement,
  fromBox: RectBox,
  toBox: RectBox
): SketchElement {
  const sx = fromBox.w > 1 ? toBox.w / fromBox.w : 1;
  const sy = fromBox.h > 1 ? toBox.h / fromBox.h : 1;
  const mapX = (x: number) => toBox.x + (x - fromBox.x) * sx;
  const mapY = (y: number) => toBox.y + (y - fromBox.y) * sy;

  if ('points' in el) {
    return {
      ...el,
      points: el.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y) })),
    };
  }
  if ('text' in el) {
    const scaleAvg = Math.max(0.4, Math.min(3, (sx + sy) / 2));
    return {
      ...el,
      x: mapX(el.x),
      y: mapY(el.y),
      fontSize: Math.max(12, Math.min(72, Math.round(el.fontSize * scaleAvg))),
    };
  }
  const nx1 = mapX(el.x);
  const ny1 = mapY(el.y);
  const nx2 = mapX(el.x + el.width);
  const ny2 = mapY(el.y + el.height);
  return {
    ...el,
    x: nx1,
    y: ny1,
    width: nx2 - nx1,
    height: ny2 - ny1,
  };
}

/**
 * Samsung Notes-style real-time stabilizer (EMA filtering + Chaikin curve smoothing)
 */
export function stabilizeIncomingPoint(
  prevPoints: SketchPoint[],
  rawPt: SketchPoint,
  level: StabilizerLevel
): SketchPoint {
  if (level === 'off' || prevPoints.length === 0) return rawPt;
  const last = prevPoints[prevPoints.length - 1];
  const alpha = level === 'strong' ? 0.28 : 0.52;
  return {
    x: last.x + (rawPt.x - last.x) * alpha,
    y: last.y + (rawPt.y - last.y) * alpha,
  };
}

export function finalizeSmoothedPoints(
  points: SketchPoint[],
  level: StabilizerLevel
): SketchPoint[] {
  if (level === 'off' || points.length < 4) return points;
  const passes = level === 'strong' ? 2 : 1;
  let current = points;
  for (let pass = 0; pass < passes; pass++) {
    const next: SketchPoint[] = [current[0]];
    for (let i = 0; i < current.length - 1; i++) {
      const p0 = current[i];
      const p1 = current[i + 1];
      next.push({
        x: 0.75 * p0.x + 0.25 * p1.x,
        y: 0.75 * p0.y + 0.25 * p1.y,
      });
      next.push({
        x: 0.25 * p0.x + 0.75 * p1.x,
        y: 0.25 * p0.y + 0.75 * p1.y,
      });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  // Decimate closely spaced points to keep JSON lean
  const simplified: SketchPoint[] = [current[0]];
  for (let i = 1; i < current.length - 1; i++) {
    const prev = simplified[simplified.length - 1];
    if (Math.hypot(current[i].x - prev.x, current[i].y - prev.y) >= 1.8) {
      simplified.push(current[i]);
    }
  }
  simplified.push(current[current.length - 1]);
  return simplified;
}

/**
 * Samsung Notes Partial (Area) Eraser: splits freehand strokes cleanly around eraser radius
 */
export function eraseElementPartially(
  el: SketchElement,
  pt: SketchPoint,
  radius: number
): SketchElement[] {
  if (!('points' in el)) {
    // Non-freehand shapes erase cleanly when touched directly
    return hitTestElement(el, pt, radius) ? [] : [el];
  }

  let touched = false;
  const segments: SketchPoint[][] = [];
  let current: SketchPoint[] = [];

  for (const p of el.points) {
    if (Math.hypot(p.x - pt.x, p.y - pt.y) <= radius) {
      touched = true;
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [];
    } else {
      current.push(p);
    }
  }
  if (current.length >= 2) {
    segments.push(current);
  }

  if (!touched) return [el];
  if (segments.length === 0) return [];

  return segments.map((pts, idx): SketchFreehandElement => ({
    ...el,
    id: idx === 0 ? el.id : crypto.randomUUID(),
    points: pts,
  }));
}

function drawFreehand(
  ctx: CanvasRenderingContext2D,
  el: SketchFreehandElement,
  color: string,
  theme: 'light' | 'dark'
) {
  const points = el.points;
  if (points.length === 0) return;
  const isHighlighter = el.type === 'highlighter';
  const preset = el.penPreset ?? 'pen';

  ctx.save();
  if (isHighlighter) {
    ctx.globalAlpha = theme === 'dark' ? 0.36 : 0.32;
    if (theme === 'light') ctx.globalCompositeOperation = 'multiply';
  } else if (preset === 'pencil') {
    ctx.globalAlpha = 0.62;
  } else {
    ctx.globalAlpha = el.opacity;
  }

  const lineWidth = isHighlighter
    ? el.strokeWidth * 4.6
    : preset === 'marker'
      ? el.strokeWidth * 1.45
      : el.strokeWidth;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = isHighlighter ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  if (preset === 'pencil') {
    ctx.setLineDash([lineWidth * 0.9, lineWidth * 0.35]);
  }

  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2;
      const my = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function buildStarPoints(x: number, y: number, w: number, h: number): [number, number][] {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.abs(w) / 2;
  const ry = Math.abs(h) / 2;
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const scale = i % 2 === 0 ? 1 : 0.44;
    pts.push([cx + Math.cos(angle) * rx * scale, cy + Math.sin(angle) * ry * scale]);
  }
  return pts;
}

function buildHeartPath(x: number, y: number, w: number, h: number): string {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const aw = Math.max(10, Math.abs(w));
  const ah = Math.max(10, Math.abs(h));
  const cx = left + aw / 2;
  return [
    `M ${cx} ${top + ah}`,
    `C ${left} ${top + ah * 0.68}, ${left} ${top + ah * 0.22}, ${left + aw * 0.27} ${top + ah * 0.14}`,
    `C ${left + aw * 0.44} ${top + ah * 0.08}, ${cx} ${top + ah * 0.24}, ${cx} ${top + ah * 0.34}`,
    `C ${cx} ${top + ah * 0.24}, ${left + aw * 0.56} ${top + ah * 0.08}, ${left + aw * 0.73} ${top + ah * 0.14}`,
    `C ${left + aw} ${top + ah * 0.22}, ${left + aw} ${top + ah * 0.68}, ${cx} ${top + ah} Z`,
  ].join(' ');
}

function buildRoundedRectPath(x: number, y: number, w: number, h: number): string {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const aw = Math.max(8, Math.abs(w));
  const ah = Math.max(8, Math.abs(h));
  const r = Math.min(18, aw * 0.25, ah * 0.25);
  return [
    `M ${left + r} ${top}`,
    `L ${left + aw - r} ${top}`,
    `Q ${left + aw} ${top} ${left + aw} ${top + r}`,
    `L ${left + aw} ${top + ah - r}`,
    `Q ${left + aw} ${top + ah} ${left + aw - r} ${top + ah}`,
    `L ${left + r} ${top + ah}`,
    `Q ${left} ${top + ah} ${left} ${top + ah - r}`,
    `L ${left} ${top + r}`,
    `Q ${left} ${top} ${left + r} ${top} Z`,
  ].join(' ');
}

function buildCalloutPath(x: number, y: number, w: number, h: number): string {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const aw = Math.max(24, Math.abs(w));
  const ah = Math.max(24, Math.abs(h));
  const bodyH = ah * 0.78;
  const r = Math.min(14, aw * 0.2, bodyH * 0.25);
  return [
    `M ${left + r} ${top}`,
    `L ${left + aw - r} ${top}`,
    `Q ${left + aw} ${top} ${left + aw} ${top + r}`,
    `L ${left + aw} ${top + bodyH - r}`,
    `Q ${left + aw} ${top + bodyH} ${left + aw - r} ${top + bodyH}`,
    `L ${left + aw * 0.42} ${top + bodyH}`,
    `L ${left + aw * 0.24} ${top + ah}`,
    `L ${left + aw * 0.26} ${top + bodyH}`,
    `L ${left + r} ${top + bodyH}`,
    `Q ${left} ${top + bodyH} ${left} ${top + bodyH - r}`,
    `L ${left} ${top + r}`,
    `Q ${left} ${top} ${left + r} ${top} Z`,
  ].join(' ');
}

function drawArrowHead(
  rc: ReturnType<typeof rough.canvas>,
  tipX: number,
  tipY: number,
  angle: number,
  strokeWidth: number,
  opts: Record<string, unknown>
) {
  const head = Math.max(12, strokeWidth * 4);
  rc.line(
    tipX,
    tipY,
    tipX - head * Math.cos(angle - Math.PI / 6.5),
    tipY - head * Math.sin(angle - Math.PI / 6.5),
    opts
  );
  rc.line(
    tipX,
    tipY,
    tipX - head * Math.cos(angle + Math.PI / 6.5),
    tipY - head * Math.sin(angle + Math.PI / 6.5),
    opts
  );
}

export function renderSketchElement(
  ctx: CanvasRenderingContext2D,
  rc: ReturnType<typeof rough.canvas>,
  el: SketchElement,
  renderStyle: SketchRenderStyle,
  theme: 'light' | 'dark'
) {
  const color = resolveInkColor(el.strokeColor, theme);

  if ('points' in el) {
    drawFreehand(ctx, el, color, theme);
    return;
  }

  if ('text' in el) {
    ctx.save();
    ctx.globalAlpha = el.opacity;
    ctx.fillStyle = color;
    const fam =
      el.fontFamily === 'comic'
        ? '"Comic Neue", "Comic Sans MS", "Comic Sans", cursive'
        : '-apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", sans-serif';
    ctx.font = `700 ${el.fontSize}px ${fam}`;
    el.text.split('\n').forEach((line, idx) => {
      ctx.fillText(line, el.x, el.y + idx * el.fontSize * 1.32);
    });
    ctx.restore();
    return;
  }

  const roughness = renderStyle === 'sketch' ? 1.55 : 0;
  const bowing = renderStyle === 'sketch' ? 1.2 : 0;
  const fillResolved = el.fillColor
    ? `${resolveInkColor(el.fillColor, theme)}29`
    : undefined;

  const opts = {
    stroke: color,
    strokeWidth: el.strokeWidth,
    roughness,
    bowing,
    seed: el.seed,
    ...(fillResolved
      ? {
          fill: fillResolved,
          fillStyle: renderStyle === 'sketch' ? 'hachure' : 'solid',
          fillWeight: 1.1,
          hachureGap: 7,
        }
      : {}),
  };

  ctx.save();
  ctx.globalAlpha = el.opacity;
  if (el.rotation) {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((el.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  switch (el.type) {
    case 'rect':
      rc.rectangle(el.x, el.y, el.width, el.height, opts);
      break;
    case 'roundedRect':
      rc.path(buildRoundedRectPath(el.x, el.y, el.width, el.height), opts);
      break;
    case 'ellipse':
      rc.ellipse(
        el.x + el.width / 2,
        el.y + el.height / 2,
        Math.abs(el.width),
        Math.abs(el.height),
        opts
      );
      break;
    case 'triangle': {
      const left = Math.min(el.x, el.x + el.width);
      const right = Math.max(el.x, el.x + el.width);
      const top = Math.min(el.y, el.y + el.height);
      const bottom = Math.max(el.y, el.y + el.height);
      rc.polygon(
        [
          [(left + right) / 2, top],
          [right, bottom],
          [left, bottom],
        ],
        opts
      );
      break;
    }
    case 'diamond': {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      rc.polygon(
        [
          [cx, el.y],
          [el.x + el.width, cy],
          [cx, el.y + el.height],
          [el.x, cy],
        ],
        opts
      );
      break;
    }
    case 'star':
      rc.polygon(buildStarPoints(el.x, el.y, el.width, el.height), opts);
      break;
    case 'heart':
      rc.path(buildHeartPath(el.x, el.y, el.width, el.height), opts);
      break;
    case 'callout':
      rc.path(buildCalloutPath(el.x, el.y, el.width, el.height), opts);
      break;
    case 'dashedLine':
      rc.line(el.x, el.y, el.x + el.width, el.y + el.height, {
        ...opts,
        strokeLineDash: [8, 6],
      });
      break;
    case 'line':
    case 'arrow':
    case 'doubleArrow': {
      const x2 = el.x + el.width;
      const y2 = el.y + el.height;
      rc.line(el.x, el.y, x2, y2, opts);
      if (Math.hypot(el.width, el.height) > 6) {
        const angle = Math.atan2(el.height, el.width);
        if (el.type === 'arrow' || el.type === 'doubleArrow') {
          drawArrowHead(rc, x2, y2, angle, el.strokeWidth, opts);
        }
        if (el.type === 'doubleArrow') {
          drawArrowHead(rc, el.x, el.y, angle + Math.PI, el.strokeWidth, opts);
        }
      }
      break;
    }
  }

  ctx.restore();
}
