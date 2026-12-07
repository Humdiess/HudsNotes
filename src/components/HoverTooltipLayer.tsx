'use client';

import { useEffect, useRef, useState } from 'react';

interface TooltipState {
  text: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom' | 'left' | 'right';
}

export function HoverTooltipLayer() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function clearTimer() {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }

    function hide() {
      clearTimer();
      activeElRef.current = null;
      setTip(null);
    }

    function computeTip(el: HTMLElement): TooltipState | null {
      const text = el.getAttribute('data-tip')?.trim();
      if (!text) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return null;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const preferred = el.getAttribute('data-tip-side');

      let placement: TooltipState['placement'] = 'top';
      if (preferred === 'left' || preferred === 'right' || preferred === 'top' || preferred === 'bottom') {
        placement = preferred;
      } else if (rect.left < 96) {
        placement = 'right';
      } else if (vw - rect.right < 96) {
        placement = 'left';
      } else if (rect.top < 72) {
        placement = 'bottom';
      } else if (vh - rect.bottom < 72) {
        placement = 'top';
      }

      if (placement === 'right' && vw - rect.right < 140) placement = 'left';
      if (placement === 'left' && rect.left < 140) placement = 'right';
      if (placement === 'top' && rect.top < 46) placement = 'bottom';
      if (placement === 'bottom' && vh - rect.bottom < 46) placement = 'top';

      let x = rect.left + rect.width / 2;
      let y = rect.top - 8;

      if (placement === 'bottom') {
        x = rect.left + rect.width / 2;
        y = rect.bottom + 8;
      } else if (placement === 'left') {
        x = rect.left - 8;
        y = rect.top + rect.height / 2;
      } else if (placement === 'right') {
        x = rect.right + 8;
        y = rect.top + rect.height / 2;
      }

      x = Math.min(vw - 12, Math.max(12, x));
      y = Math.min(vh - 12, Math.max(12, y));

      return { text, x, y, placement };
    }

    function showFor(el: HTMLElement, delayMs: number) {
      clearTimer();
      activeElRef.current = el;
      timerRef.current = window.setTimeout(() => {
        if (activeElRef.current !== el) return;
        const next = computeTip(el);
        if (next) setTip(next);
      }, delayMs);
    }

    function onPointerOver(e: PointerEvent) {
      if (e.pointerType === 'touch') return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tip]');
      if (!target) {
        if (activeElRef.current) hide();
        return;
      }
      if (activeElRef.current === target) return;
      showFor(target, 110);
    }

    function onPointerOut(e: PointerEvent) {
      const current = activeElRef.current;
      if (!current) return;
      const related = e.relatedTarget as HTMLElement | null;
      if (related && current.contains(related)) return;
      const nextTarget = related?.closest<HTMLElement>('[data-tip]');
      if (!nextTarget) hide();
    }

    function onFocusIn(e: FocusEvent) {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tip]');
      if (!el) return;
      if (!el.matches(':focus-visible')) return;
      showFor(el, 80);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') hide();
    }

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!tip) return null;

  const transformClass =
    tip.placement === 'top'
      ? '-translate-x-1/2 -translate-y-full'
      : tip.placement === 'bottom'
        ? '-translate-x-1/2'
        : tip.placement === 'left'
          ? '-translate-x-full -translate-y-1/2'
          : '-translate-y-1/2';

  return (
    <div
      role="tooltip"
      data-print-hide="true"
      style={{ left: `${tip.x}px`, top: `${tip.y}px` }}
      className={`pointer-events-none fixed z-[140] ${transformClass} px-2.5 py-1 rounded-[8px] bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[11px] font-medium leading-tight shadow-[var(--shadow-popover)] whitespace-nowrap max-w-[260px] truncate`}
    >
      {tip.text}
    </div>
  );
}
