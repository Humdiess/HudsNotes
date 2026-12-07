'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { AuthUser } from '@/types/note';
import { createClient as createSupabaseBrowserClient } from '@/utils/supabase/client';
import {
  CursorIcon,
  EraserIcon,
  EyeIcon,
  EyeOffIcon,
  GitHubIcon,
  HighlighterIcon,
  ImageIcon,
  MoonIcon,
  PenIcon,
  ShapesIcon,
  ShieldLockIcon,
  SunIcon,
  TableIcon,
} from '@/components/icons/Icons';
import { useTheme } from '@/components/ThemeProvider';

interface LandingAuthPageProps {
  storageMode: 'supabase' | 'local';
  onAuthenticated: (payload: {
    user: AuthUser;
    storageMode: 'supabase' | 'local';
    legacyCount: { notes: number; folders: number };
  }) => void;
}

type ShowcaseTab = 'canvas' | 'multiplayer' | 'encrypted';
type PreviewPaper = 'dots' | 'grid' | 'lines' | 'blank';
type DemoDock = 'bottom' | 'left' | 'right' | 'top';

interface DemoStroke {
  color: string;
  width: number;
  alpha: number;
  points: Array<{ x: number; y: number }>;
}

const GITHUB_REPO_URL = 'https://github.com/Humdiess/Huds-Notes';

const DEMO_INK_COLORS = [
  { id: 'amber', label: 'Tinta Amber', light: '#9A5400', dark: '#F0A830', width: 3, alpha: 1 },
  { id: 'ink', label: 'Tinta Hitam', light: '#1C1C1E', dark: '#F5F5F7', width: 2.6, alpha: 1 },
  { id: 'cobalt', label: 'Tinta Biru', light: '#1D4ED8', dark: '#60A5FA', width: 2.8, alpha: 1 },
  { id: 'stabilo', label: 'Stabilo Kuning', light: '#FACC15', dark: '#EAB308', width: 14, alpha: 0.36 },
] as const;

function GreekMeanderBorder({
  className = 'text-[var(--accent)]/35',
  height = 14,
}: {
  className?: string;
  height?: number;
}) {
  const patternId = useId();
  return (
    <div aria-hidden="true" className={`w-full overflow-hidden leading-none ${className}`}>
      <svg
        width="100%"
        height={height}
        preserveAspectRatio="none"
        className="block w-full"
      >
        <defs>
          <pattern
            id={patternId}
            width="28"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M0 13 H12 V3 H4 V9 H8 V6 M12 13 H28 M16 13 V1 H28 M20 13 V5 H26 V9 H23"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="square"
            />
          </pattern>
        </defs>
        <rect width="100%" height={height} fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}

function ClassicalLaurelAccent({ className = '' }: { className?: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 20c-4.5-2-7.5-6.2-7.5-11.5" />
      <path d="M12 20c4.5-2 7.5-6.2 7.5-11.5" />
      <path d="M5.5 12.5c2 0 3.2 1 3.5 2.5" />
      <path d="M5 8.5c2 .2 3.2 1.2 3.5 2.5" />
      <path d="M18.5 12.5c-2 0-3.2 1-3.5 2.5" />
      <path d="M19 8.5c-2 .2-3.2 1.2-3.5 2.5" />
      <path d="M12 5.5v14.5" opacity="0.45" />
    </svg>
  );
}

function getInitialOAuthError(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('authError') === 'oauth'
    ? 'Masuk dengan Google gagal atau dibatalkan. Silakan coba lagi.'
    : null;
}

function getPreviewPaperStyle(paper: PreviewPaper): React.CSSProperties {
  if (paper === 'dots') {
    return {
      backgroundImage:
        'radial-gradient(circle, var(--border-subtle) 1.25px, transparent 1.25px)',
      backgroundSize: '20px 20px',
    };
  }
  if (paper === 'grid') {
    return {
      backgroundImage:
        'linear-gradient(to right, color-mix(in srgb, var(--border-subtle) 58%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--border-subtle) 58%, transparent) 1px, transparent 1px)',
      backgroundSize: '22px 22px',
    };
  }
  if (paper === 'lines') {
    return {
      backgroundImage:
        'linear-gradient(to bottom, transparent 27px, color-mix(in srgb, var(--border-subtle) 65%, transparent) 28px)',
      backgroundSize: '100% 28px',
    };
  }
  return {};
}

export function LandingAuthPage({
  storageMode,
  onAuthenticated,
}: LandingAuthPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [showcase, setShowcase] = useState<ShowcaseTab>('canvas');
  const [previewPaper, setPreviewPaper] = useState<PreviewPaper>('dots');
  const [demoDock, setDemoDock] = useState<DemoDock>('left');

  // Playable mini-sketchpad right on the Alexandrian Codex folio
  const demoCanvasRef = useRef<HTMLCanvasElement>(null);
  const demoDrawingRef = useRef<DemoStroke | null>(null);
  const [demoStrokes, setDemoStrokes] = useState<DemoStroke[]>([]);
  const [activeDemoInk, setActiveDemoInk] = useState<(typeof DEMO_INK_COLORS)[number]['id']>('amber');

  // Interactive resizable card inside the hero folio
  const [cardSize, setCardSize] = useState({ w: 158, h: 98 });
  const [isResizingCard, setIsResizingCard] = useState(false);

  // Interactive direct-drag AES-256-GCM X-Ray Lens
  const xrayStageRef = useRef<HTMLDivElement>(null);
  const [cipherReveal, setCipherReveal] = useState(48);
  const [draggingXray, setDraggingXray] = useState(false);

  // Auth form state
  const authCardRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => getInitialOAuthError());
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const redrawDemoCanvas = useCallback(
    (extra?: DemoStroke | null) => {
      const canvas = demoCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(rect.width * dpr);
      const targetH = Math.floor(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const all = extra ? [...demoStrokes, extra] : demoStrokes;
      for (const stroke of all) {
        if (stroke.points.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = stroke.alpha;
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        if (stroke.points.length === 1) {
          ctx.lineTo(stroke.points[0].x + 0.5, stroke.points[0].y + 0.5);
        } else {
          for (let i = 1; i < stroke.points.length - 1; i++) {
            const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
            const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
            ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
          }
          const last = stroke.points[stroke.points.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    },
    [demoStrokes]
  );

  useEffect(() => {
    if (showcase !== 'canvas') return;
    redrawDemoCanvas();
  }, [redrawDemoCanvas, showcase, theme]);

  function handleDemoPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ink = DEMO_INK_COLORS.find((c) => c.id === activeDemoInk) ?? DEMO_INK_COLORS[0];
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    const nextStroke: DemoStroke = {
      color: theme === 'dark' ? ink.dark : ink.light,
      width: ink.width,
      alpha: ink.alpha,
      points: [{ x: e.clientX - rect.left, y: e.clientY - rect.top }],
    };
    demoDrawingRef.current = nextStroke;
    redrawDemoCanvas(nextStroke);
  }

  function handleDemoPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const active = demoDrawingRef.current;
    if (!active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const prev = active.points[active.points.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2.2) {
      active.points.push(pt);
      redrawDemoCanvas(active);
    }
  }

  function handleDemoPointerUp() {
    const finished = demoDrawingRef.current;
    demoDrawingRef.current = null;
    if (!finished) return;
    setDemoStrokes((prev) => [...prev.slice(-24), finished]);
  }

  function startDemoCardResize(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = cardSize.w;
    const origH = cardSize.h;
    setIsResizingCard(true);

    function onMove(ev: PointerEvent) {
      setCardSize({
        w: Math.min(214, Math.max(126, Math.round(origW + (ev.clientX - startX)))),
        h: Math.min(134, Math.max(82, Math.round(origH + (ev.clientY - startY)))),
      });
    }
    function onUp() {
      setIsResizingCard(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startXrayDrag(e: React.PointerEvent<HTMLDivElement>) {
    const stage = xrayStageRef.current;
    if (!stage) return;
    e.preventDefault();
    setDraggingXray(true);

    const updateFromClientX = (clientX: number) => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.round(((clientX - rect.left) / rect.width) * 100);
      setCipherReveal(Math.min(90, Math.max(10, pct)));
    };
    updateFromClientX(e.clientX);

    function onMove(ev: PointerEvent) {
      updateFromClientX(ev.clientX);
    }
    function onUp() {
      setDraggingXray(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function scrollToAuth(mode: 'login' | 'register') {
    setAuthTab(mode);
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      if (mode === 'register') {
        document.getElementById('auth-name')?.focus();
      } else {
        emailInputRef.current?.focus();
      }
    }, 320);
  }

  async function handleGoogleAuth() {
    setError(null);
    setInfoNotice(null);
    if (
      storageMode !== 'supabase' ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      setError('Login Google aktif saat terhubung ke Supabase Auth.');
      return;
    }

    setOauthLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/api/auth/callback`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (oauthErr) {
        setError(
          oauthErr.message ||
            'Gagal memulai login Google. Pastikan Google Provider sudah aktif di Supabase.'
        );
        setOauthLoading(false);
      }
    } catch {
      setError('Tidak dapat terhubung ke Google Sign-In.');
      setOauthLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);

    if (authTab === 'register' && displayName.trim().length < 2) {
      setError('Nama minimal 2 karakter.');
      return;
    }
    if (!email.trim()) {
      setError('Masukkan alamat email terlebih dahulu.');
      return;
    }
    if (authTab === 'register' && password.length < 8) {
      setError('Password minimal 8 karakter.');
      return;
    }
    if (!password) {
      setError('Masukkan password terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        authTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const bodyPayload =
        authTab === 'register'
          ? { displayName: displayName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });

      const payload = (await res.json()) as {
        authenticated?: boolean;
        needsEmailConfirm?: boolean;
        user?: AuthUser | null;
        storageMode?: 'supabase' | 'local';
        legacyCount?: { notes: number; folders: number };
        error?: { message?: string };
      };

      if (!res.ok) {
        setError(
          payload.error?.message ||
            (authTab === 'register'
              ? 'Gagal membuat akun.'
              : 'Email atau password salah.')
        );
        return;
      }

      if (payload.needsEmailConfirm) {
        setInfoNotice(
          'Akun berhasil dibuat. Cek kotak masuk email kamu untuk konfirmasi, lalu masuk kembali.'
        );
        setAuthTab('login');
        return;
      }

      if (payload.authenticated && payload.user) {
        onAuthenticated({
          user: payload.user,
          storageMode: payload.storageMode ?? 'supabase',
          legacyCount: payload.legacyCount ?? { notes: 0, folders: 0 },
        });
      }
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi internetmu.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] relative overflow-x-hidden"
      style={{
        backgroundImage:
          theme === 'dark'
            ? 'radial-gradient(ellipse 68% 46% at 18% 0%, rgba(240, 168, 48, 0.11), transparent 68%)'
            : 'radial-gradient(ellipse 68% 46% at 18% 0%, rgba(154, 84, 0, 0.09), transparent 68%)',
      }}
    >
      {/* Classical Greek Meander Top Architectural Frieze (Zero Header Bar!) */}
      <div className="w-full border-b border-[var(--border-subtle)]/75 bg-[var(--bg-sidebar)]/50">
        <GreekMeanderBorder className="text-[var(--accent)]/40" height={14} />
      </div>

      {/* Subtle Floating Corner Controls: GitHub Open Source + Theme Switcher (No Navbar Chrome) */}
      <div className="fixed top-5 right-4 sm:right-7 z-40 flex items-center gap-2">
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Lihat repositori HudsNotes di GitHub"
          data-tip="Open source di GitHub (Humdiess/Huds-Notes)"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/92 backdrop-blur-sm hover:bg-[var(--bg-hover)] text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-float)] transition-colors"
        >
          <GitHubIcon size={15} />
          <span className="hidden sm:inline">GitHub</span>
        </a>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === 'light'
              ? 'Aktifkan mode gelap Malam'
              : 'Aktifkan mode terang Kertas'
          }
          data-tip={theme === 'light' ? 'Ganti ke mode gelap' : 'Ganti ke mode terang'}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/92 backdrop-blur-sm hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-float)] transition-colors"
        >
          {theme === 'light' ? <MoonIcon size={14} /> : <SunIcon size={14} />}
          <span className="hidden sm:inline">{theme === 'light' ? 'Malam' : 'Kertas'}</span>
        </button>
      </div>

      {/* Subtle Architectural Fluted Stone Backdrop along Hero */}
      <main id="main-content" tabIndex={-1} className="flex-1 w-full relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[760px] greek-fluted-backdrop opacity-55"
        />

        {/* SECTION 1: HEADERLESS ATHENIAN SANCTUARY HERO + INTEGRATED LOGO + PLAYABLE CODEX + MARBLE STELE LOGIN */}
        <section className="relative z-10 w-full max-w-[1260px] mx-auto px-4 sm:px-8 pt-16 pb-14 sm:pt-12 sm:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-9 lg:gap-12 items-start">
          {/* Left Stage (7 cols): Integrated Medallion Logo + Monumental Classical Serif Title + Philosopher Etching + Playable Codex Desk */}
          <div className="lg:col-span-7 space-y-6 relative">
            {/* Subtle Museum-Grade Classical Greek Philosopher Engraving blended into Marble */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/thinker-greek.jpg"
              alt=""
              aria-hidden="true"
              width={290}
              height={290}
              className="thinker-etch-surface pointer-events-none select-none hidden sm:block absolute -top-5 -right-2 w-[235px] md:w-[270px] h-auto opacity-[0.26] dark:opacity-[0.28] z-0"
            />

            {/* Integrated Brand Seal (App Logo merged directly into the landing poster!) */}
            <div className="relative z-10 flex items-center gap-3.5">
              <div className="relative p-1 rounded-[14px] border border-[var(--accent)]/45 bg-[var(--bg-elevated)] shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/hudsnotes-icon.png"
                  alt="Logo HudsNotes"
                  width={46}
                  height={46}
                  fetchPriority="high"
                  className="w-11.5 h-11.5 rounded-[10px] block"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-classical-caps text-lg sm:text-xl font-bold tracking-[0.14em] text-[var(--text-primary)]">
                    HUDSNOTES
                  </span>
                  <ClassicalLaurelAccent className="text-[var(--accent)] w-5 h-5" />
                </div>
                <p className="font-classical-caps text-[10px] sm:text-[11px] tracking-[0.2em] text-[var(--text-secondary)] uppercase mt-0.5">
                  Ruang Catatan Terbuka · Open Source
                </p>
              </div>
            </div>

            {/* Monumental Classical Display Headline */}
            <div className="relative z-10 space-y-4">
              <h1 className="font-classical-display text-[clamp(3.05rem,2.1rem+3.8vw,5.15rem)] font-semibold tracking-[-0.025em] leading-[0.95] text-[var(--text-primary)]">
                <span className="block">Kebebasan</span>
                <span className="relative inline-block italic text-[var(--accent)] pr-2">
                  <span>mencatat.</span>
                  <svg
                    viewBox="0 0 320 18"
                    fill="none"
                    aria-hidden="true"
                    className="w-full h-[13px] -mt-2 block overflow-visible"
                  >
                    <path
                      d="M4 12.5C82 4.5 224 3.5 316 11"
                      stroke="var(--accent)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      className="huds-underline-draw"
                    />
                  </svg>
                </span>
              </h1>

              <p className="text-[15px] sm:text-[16.5px] text-[var(--text-secondary)] leading-relaxed max-w-[54ch]">
                Tulis gagasan, beri stabilo warna, coret diagram bebas langsung di atas teks, ubah ukuran gambar dari 8 titik, lalu ajak teman menyunting bersama secara realtime.
              </p>

              {/* Quick Jump to Auth Card on Mobile Phones so login is 1 tap away */}
              <div className="flex lg:hidden flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToAuth('login')}
                  className="min-h-[42px] px-4 rounded-[10px] bg-[var(--accent)] text-[var(--text-on-accent)] text-sm font-semibold"
                >
                  Masuk Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => scrollToAuth('register')}
                  className="min-h-[42px] px-4 rounded-[10px] border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] text-sm font-semibold"
                >
                  Daftar Gratis
                </button>
              </div>
            </div>

            {/* Interactive Playable Alexandrian Codex Desk */}
            <div className="relative z-10 rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] overflow-hidden">
              {/* Classical Scroll Binding Spine */}
              <div
                aria-hidden="true"
                className="hidden sm:flex flex-col items-center justify-evenly absolute inset-y-0 left-0 w-4 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] z-20"
              >
                <span className="w-1.5 h-4 rounded-full border border-[var(--accent)]/45" />
                <span className="w-1.5 h-4 rounded-full border border-[var(--accent)]/45" />
                <span className="w-1.5 h-4 rounded-full border border-[var(--accent)]/45" />
              </div>

              {/* Codex Chapter Tabs + Interactive Paper Selector */}
              <div className="sm:pl-6 px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/80 flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Pratinjau fitur HudsNotes"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-[9px] bg-[var(--bg-muted)]"
                >
                  {(
                    [
                      { id: 'canvas', num: 'I', label: 'Coret & Teks' },
                      { id: 'multiplayer', num: 'II', label: 'Multiplayer' },
                      { id: 'encrypted', num: 'III', label: 'Terenkripsi' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={showcase === item.id}
                      onClick={() => setShowcase(item.id)}
                      className={`px-2.5 h-8 rounded-[7px] text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                        showcase === item.id
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="font-classical-caps text-[10px] font-bold text-[var(--accent)]">
                        {item.num}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>

                {showcase === 'canvas' && (
                  <div
                    role="group"
                    aria-label="Coba pola kertas"
                    className="inline-flex items-center gap-0.5 text-[11px]"
                  >
                    {(
                      [
                        { id: 'dots', label: 'Titik' },
                        { id: 'grid', label: 'Kotak' },
                        { id: 'lines', label: 'Garis' },
                        { id: 'blank', label: 'Polos' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={previewPaper === p.id}
                        onClick={() => setPreviewPaper(p.id)}
                        className={`px-2 h-7 rounded-[6px] font-medium transition-colors ${
                          previewPaper === p.id
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}

                {showcase === 'multiplayer' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Live · 2 aktif</span>
                  </span>
                )}

                {showcase === 'encrypted' && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)]">
                    <ShieldLockIcon size={13} className="text-[var(--accent)]" />
                    <span>AES-256-GCM · HKDF</span>
                  </span>
                )}
              </div>

              {/* Interactive Codex Parchment Surface */}
              <div
                className="relative sm:pl-7 px-4 py-5 h-[342px] sm:h-[358px] overflow-hidden select-none"
                style={
                  showcase === 'canvas'
                    ? getPreviewPaperStyle(previewPaper)
                    : getPreviewPaperStyle('dots')
                }
              >
                {showcase === 'canvas' && (
                  <div key="stage-canvas" className="huds-stage-enter relative h-full flex flex-col justify-between">
                    {/* Live Freehand Drawing Canvas over the Folio */}
                    <canvas
                      ref={demoCanvasRef}
                      aria-label="Kanvas mini interaktif: coba coret langsung di sini"
                      onPointerDown={handleDemoPointerDown}
                      onPointerMove={handleDemoPointerMove}
                      onPointerUp={handleDemoPointerUp}
                      onPointerCancel={handleDemoPointerUp}
                      style={{ touchAction: 'none' }}
                      className="absolute inset-0 z-10 w-full h-full cursor-crosshair"
                    />

                    {/* Editorial Note Header + Stabilo Sweep */}
                    <div className="pointer-events-none relative z-0 space-y-1.5 max-w-[70%]">
                      <p className="font-classical-caps text-[10px] tracking-[0.16em] text-[var(--accent)]">
                        COBA CORET LANGSUNG DI LEMBAR INI
                      </p>
                      <p className="font-classical-display text-xl sm:text-2xl font-bold tracking-[-0.015em] text-[var(--text-primary)] leading-tight">
                        Catatan Kuliah &amp; Sketsa Bebas
                      </p>
                      <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                        Output berubah tepat saat{' '}
                        <span className="relative inline-block px-1 text-[#1C1C1E] font-semibold">
                          <span
                            aria-hidden="true"
                            className="huds-motion-highlight absolute inset-0 rounded-[4px] bg-[#FEF08A]"
                          />
                          <span className="relative">clock rising edge</span>
                        </span>{' '}
                        aktif pada pin masukan.
                      </p>
                    </div>

                    {/* Mid Stage: Hand-Drawn Diagram SVG & Resizable Table Card */}
                    <div className="relative z-0 flex items-end justify-between gap-3 pb-10">
                      <svg
                        viewBox="0 0 305 114"
                        className="pointer-events-none w-[58%] sm:w-[54%] h-[114px] overflow-visible"
                        aria-hidden="true"
                      >
                        <circle
                          cx="142"
                          cy="56"
                          r="46"
                          fill="none"
                          stroke="var(--accent)"
                          strokeOpacity="0.22"
                          strokeWidth="1.2"
                          strokeDasharray="4 4"
                        />
                        <rect
                          x="4"
                          y="12"
                          width="82"
                          height="84"
                          rx="4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          className="huds-motion-stroke text-[var(--text-primary)]"
                        />
                        <text x="16" y="38" fontSize="15" fontWeight="700" fill="currentColor" className="font-comic-note text-[var(--text-primary)]">J</text>
                        <text x="16" y="82" fontSize="15" fontWeight="700" fill="currentColor" className="font-comic-note text-[var(--text-primary)]">K</text>
                        <text x="68" y="38" fontSize="14" fontWeight="700" fill="currentColor" className="font-comic-note text-[var(--accent)]">Q</text>
                        <path
                          d="M 92 36 C 126 36, 138 36, 174 36 M 165 29 L 176 36 L 165 43"
                          fill="none"
                          stroke="var(--accent)"
                          strokeWidth="2.3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="huds-motion-stroke"
                        />
                        <rect
                          x="182"
                          y="12"
                          width="82"
                          height="84"
                          rx="4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          className="huds-motion-stroke text-[var(--text-primary)]"
                        />
                        <text x="194" y="38" fontSize="15" fontWeight="700" fill="currentColor" className="font-comic-note text-[var(--text-primary)]">J2</text>
                        <text x="194" y="82" fontSize="15" fontWeight="700" fill="currentColor" className="font-comic-note text-[var(--text-primary)]">K2</text>
                      </svg>

                      {/* Actually Resizable Table Card */}
                      <div
                        style={{ width: `${cardSize.w}px`, minHeight: `${cardSize.h}px` }}
                        className="hidden sm:block relative z-20 shrink-0 rounded-[9px] border-2 border-[var(--accent)] bg-[var(--bg-canvas)]/95 p-2.5 font-comic-note text-[11px] shadow-sm"
                      >
                        <span aria-hidden="true" className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)]" />
                        <span aria-hidden="true" className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)]" />
                        <span aria-hidden="true" className="absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--accent)]" />
                        <button
                          type="button"
                          onPointerDown={startDemoCardResize}
                          aria-label="Coba tarik sudut untuk ubah ukuran kartu"
                          data-tip="Tarik sudut ini untuk coba ubah ukuran bebas"
                          className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-[var(--accent)] border-2 border-[var(--bg-elevated)] shadow-sm hover:scale-125 transition-transform cursor-nwse-resize"
                        />
                        <span aria-hidden="true" className="absolute top-1/2 -left-1 -translate-y-1/2 w-1.5 h-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--accent)]" />
                        <span aria-hidden="true" className="absolute top-1/2 -right-1 -translate-y-1/2 w-1.5 h-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--accent)]" />

                        <div className="grid grid-cols-3 gap-1 border-b border-dashed border-[var(--border-control)] pb-1 font-bold text-[var(--accent)]">
                          <span>J</span>
                          <span>K</span>
                          <span>Q+</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 pt-1 text-[var(--text-primary)]">
                          <span>0</span>
                          <span>0</span>
                          <span>Tetap</span>
                          <span>1</span>
                          <span>1</span>
                          <span>Toggle</span>
                        </div>
                        <span className="pointer-events-none absolute -bottom-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-[5px] bg-[var(--text-primary)] text-[var(--bg-canvas)] font-sans text-[9px] font-semibold tabular-nums whitespace-nowrap">
                          {isResizingCard ? `${cardSize.w} × ${cardSize.h}` : `${cardSize.w} × ${cardSize.h} · tarik sudut`}
                        </span>
                      </div>
                    </div>

                    {/* Floating Interactive Ink Selector Pill */}
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-elevated)]/95 border border-[var(--border-subtle)] shadow-[var(--shadow-float)]">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)] pr-1 hidden sm:inline">
                        Coba pena:
                      </span>
                      {DEMO_INK_COLORS.map((c) => {
                        const active = activeDemoInk === c.id;
                        const hex = theme === 'dark' ? c.dark : c.light;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-label={c.label}
                            aria-pressed={active}
                            data-tip={c.label}
                            onClick={() => setActiveDemoInk(c.id)}
                            className={`w-6 h-6 rounded-full inline-flex items-center justify-center transition-transform ${
                              active
                                ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-elevated)] scale-110'
                                : 'hover:scale-105'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full border border-black/15"
                              style={{ backgroundColor: hex, opacity: c.alpha < 1 ? 0.75 : 1 }}
                            />
                          </button>
                        );
                      })}
                      {demoStrokes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDemoStrokes([])}
                          className="ml-1 px-2 h-6 rounded-full text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                        >
                          Bersihkan
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {showcase === 'multiplayer' && (
                  <div key="stage-multiplayer" className="huds-stage-enter relative h-full flex flex-col justify-between">
                    <div>
                      <p className="font-classical-caps text-[10px] tracking-[0.16em] text-[var(--accent)]">
                        KOLABORASI REALTIME LINTAS BROWSER
                      </p>
                      <p className="font-classical-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-0.5">
                        Diskusi Kelompok · Arsitektur Sistem
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-[48ch]">
                        Satu tautan cukup untuk mengundang rekan mengetik, menyorot, dan mencoret bersama di lembar yang sama.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[470px] pb-3">
                      <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 shadow-xs">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Agenda Diskusi
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-2">
                          [x] Rangkum tesis utama bab 4
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-1">
                          [x] Sketsa alur diagram blok
                        </p>
                        <p className="text-[11px] text-[var(--accent)] font-medium mt-1">
                          [ ] Ekspor PDF vektor untuk cetak
                        </p>
                      </div>
                      <div className="rounded-[12px] border border-dashed border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 p-3.5 font-comic-note">
                        <p className="text-xs font-bold text-[var(--accent)]">
                          Coretan bersama
                        </p>
                        <p className="text-[11px] text-[var(--text-primary)] mt-1.5 leading-relaxed">
                          Setiap goresan, gambar, dan catatan langsung hadir di semua browser aktif.
                        </p>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="huds-motion-cursor-a pointer-events-none absolute left-0 top-14 flex items-start gap-1"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="#9A5400">
                        <path d="M5 3l14 8-6.5 1.8L10 19 5 3Z" />
                      </svg>
                      <span className="px-2 py-0.5 rounded-full bg-[#9A5400] text-white text-[10px] font-semibold shadow-xs">
                        Hudi
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="huds-motion-cursor-b pointer-events-none absolute left-0 top-10 flex items-start gap-1"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="#1D4ED8">
                        <path d="M5 3l14 8-6.5 1.8L10 19 5 3Z" />
                      </svg>
                      <span className="px-2 py-0.5 rounded-full bg-[#1D4ED8] text-white text-[10px] font-semibold shadow-xs">
                        Raka
                      </span>
                    </div>
                  </div>
                )}

                {showcase === 'encrypted' && (
                  <div key="stage-encrypted" className="huds-stage-enter relative h-full flex flex-col justify-between gap-3">
                    <div
                      ref={xrayStageRef}
                      onPointerDown={startXrayDrag}
                      className={`relative flex-1 rounded-[13px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] overflow-hidden ${
                        draggingXray ? 'cursor-ew-resize' : 'cursor-ew-resize'
                      }`}
                    >
                      <div className="p-5 space-y-2 h-full flex flex-col justify-center">
                        <span className="font-classical-caps text-[10px] tracking-[0.16em] font-semibold text-[var(--accent)]">
                          DI LAYAR PEMILIK AKUN
                        </span>
                        <p className="font-classical-display text-xl font-bold text-[var(--text-primary)]">
                          Catatan Pribadi · Riset &amp; Sketsa
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-[44ch]">
                          Judul, struktur folder, paragraf, tabel, dan koordinat coretan hanya terbuka setelah sesi kamu diverifikasi server.
                        </p>
                      </div>

                      <div
                        style={{ clipPath: `inset(0 0 0 ${cipherReveal}%)` }}
                        className="absolute inset-0 bg-[#18181B] text-[#F5F5F7] p-5 flex flex-col justify-center"
                      >
                        <span className="font-classical-caps text-[10px] tracking-[0.16em] font-semibold text-[#F0A830] mb-1.5">
                          TERSIMPAN DI DATABASE POSTGRES
                        </span>
                        <p className="font-mono text-[11px] text-[#E4E4E7] break-all leading-relaxed">
                          enc:v1:9kR2mQx:7aP0zL:c48f19e0b2a7d91c6e44f301a8d2c790e1f5b8a4d2c9...
                        </p>
                        <p className="text-[11px] text-[#A1A1AA] mt-2">
                          Kunci turunan unik per pengguna (HKDF-SHA256) + isolasi Row Level Security.
                        </p>
                      </div>

                      <div
                        aria-hidden="true"
                        style={{ left: `${cipherReveal}%` }}
                        className="pointer-events-none absolute inset-y-0 -translate-x-1/2 flex flex-col items-center justify-center"
                      >
                        <div className="w-0.5 flex-1 bg-[var(--accent)]" />
                        <div className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--text-on-accent)] shadow-md flex items-center justify-center text-[11px] font-bold">
                          ↔
                        </div>
                        <div className="w-0.5 flex-1 bg-[var(--accent)]" />
                      </div>
                    </div>

                    <label className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-xs">
                      <span className="font-medium text-[var(--text-primary)] shrink-0">
                        Seret pembatas untuk intip isi di database
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={90}
                        value={cipherReveal}
                        aria-label="Geser perbandingan teks asli dan ciphertext database"
                        onChange={(e) => setCipherReveal(Number(e.target.value))}
                        className="w-32 sm:w-40 h-1.5 accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Stage (5 cols): Classical Marble Stele Auth Sanctuary Card */}
          <div ref={authCardRef} className="lg:col-span-5 lg:sticky lg:top-8 lg:pt-4">
            <div className="w-full max-w-[444px] mx-auto lg:ml-auto rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-popover)] overflow-hidden">
              {/* Engraved Bronze Classical Crest */}
              <div className="bg-[var(--bg-sidebar)]/80 border-b border-[var(--border-subtle)]">
                <GreekMeanderBorder className="text-[var(--accent)]/45" height={10} />
                <div className="px-6 sm:px-7 py-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-classical-caps text-[10px] tracking-[0.18em] text-[var(--accent)] font-semibold">
                      {authTab === 'login' ? 'AKSES RUANG CATATAN' : 'MULAI GRATIS'}
                    </p>
                    <h2 className="font-classical-display text-[26px] font-bold tracking-[-0.015em] text-[var(--text-primary)] leading-tight mt-0.5">
                      {authTab === 'login' ? 'Masuk ke HudsNotes' : 'Buat Akun Baru'}
                    </h2>
                  </div>
                  <ClassicalLaurelAccent className="w-7 h-7 text-[var(--accent)]/75 shrink-0" />
                </div>
              </div>

              <div className="p-6 sm:p-7">
                {/* Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Pilih masuk atau daftar akun"
                  className="grid grid-cols-2 gap-1 p-1 rounded-[10px] bg-[var(--bg-muted)] mb-5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'login'}
                    onClick={() => {
                      setAuthTab('login');
                      setError(null);
                      setInfoNotice(null);
                    }}
                    className={`min-h-[38px] rounded-[7px] text-xs font-semibold transition-colors ${
                      authTab === 'login'
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'register'}
                    onClick={() => {
                      setAuthTab('register');
                      setError(null);
                      setInfoNotice(null);
                    }}
                    className={`min-h-[38px] rounded-[7px] text-xs font-semibold transition-colors ${
                      authTab === 'register'
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Daftar Akun
                  </button>
                </div>

                {/* Google OAuth Button */}
                <button
                  type="button"
                  disabled={oauthLoading || submitting}
                  onClick={() => void handleGoogleAuth()}
                  className="w-full min-h-[44px] px-4 rounded-[10px] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] disabled:opacity-60 border border-[var(--border-control)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2.5 transition-colors mb-4"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>
                    {oauthLoading
                      ? 'Mengarahkan ke Google...'
                      : authTab === 'register'
                        ? 'Daftar dengan Google'
                        : 'Lanjutkan dengan Google'}
                  </span>
                </button>

                <div className="relative flex items-center justify-center mb-4">
                  <span aria-hidden="true" className="w-full border-t border-[var(--border-subtle)]" />
                  <span className="px-2.5 text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--bg-elevated)] shrink-0">
                    atau dengan email
                  </span>
                  <span aria-hidden="true" className="w-full border-t border-[var(--border-subtle)]" />
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
                  {authTab === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                      >
                        Nama Panggilan
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        autoComplete="name"
                        maxLength={50}
                        value={displayName}
                        onChange={(e) => {
                          setDisplayName(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Nama tampilanmu"
                        className="w-full min-h-[44px] px-3.5 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                    >
                      Email
                    </label>
                    <input
                      ref={emailInputRef}
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="nama@email.com"
                      className="w-full min-h-[44px] px-3.5 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={
                          authTab === 'register' ? 'new-password' : 'current-password'
                        }
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder={
                          authTab === 'register'
                            ? 'Minimal 8 karakter'
                            : 'Masukkan password akun'
                        }
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? 'auth-error' : undefined}
                        className="w-full min-h-[44px] pl-3.5 pr-11 rounded-[10px] bg-[var(--bg-canvas)] border border-[var(--border-control)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? 'Sembunyikan password' : 'Tampilkan password'
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        {showPassword ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      id="auth-error"
                      role="alert"
                      className="rounded-[10px] bg-[var(--danger-soft)] border border-[var(--danger)]/25 px-3 py-2 text-xs text-[var(--danger)] font-medium"
                    >
                      {error}
                    </div>
                  )}

                  {infoNotice && (
                    <div
                      role="status"
                      className="rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-3 py-2 text-xs text-[var(--accent)] font-medium"
                    >
                      {infoNotice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-[var(--text-on-accent)] text-sm font-semibold active:scale-[0.99] transition-all"
                  >
                    {submitting
                      ? authTab === 'register'
                        ? 'Membuat akun...'
                        : 'Memverifikasi...'
                      : authTab === 'register'
                        ? 'Buat Akun Gratis'
                        : 'Masuk ke Ruang Catatan'}
                  </button>
                </form>

                <p className="mt-5 text-[11px] text-[var(--text-secondary)] text-center leading-relaxed">
                  Terenkripsi AES-256-GCM per akun di server dan terisolasi penuh lewat Row Level Security.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: MONUMENTAL OBSIDIAN INSCRIPTION SLAB (THE FOUR PILLARS + SCHOLAR SILHOUETTE) */}
        <section className="w-full bg-[#191817] text-[#FAF9F6] relative overflow-hidden">
          <GreekMeanderBorder className="text-[#F0A830]/35" height={14} />

          <div className="max-w-[1260px] mx-auto px-4 sm:px-8 py-16 sm:py-24 space-y-12 relative">
            {/* Golden Age Polymath Scholar Engraving etched subtly into the obsidian stone */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/thinker-polymath.jpg"
              alt=""
              aria-hidden="true"
              width={360}
              height={360}
              loading="lazy"
              className="thinker-etch-obsidian pointer-events-none select-none hidden md:block absolute right-4 lg:right-8 top-10 w-[280px] lg:w-[340px] h-auto opacity-[0.34] z-0"
            />

            <div className="relative z-10 max-w-[740px] space-y-4">
              <p className="font-classical-caps text-[11px] tracking-[0.22em] text-[#F0A830] uppercase">
                Prinsip HudsNotes
              </p>
              <h2 className="font-classical-display text-[clamp(2.2rem,1.6rem+2.5vw,3.65rem)] font-semibold leading-[1.06] tracking-[-0.015em]">
                &ldquo;Pikiran tidak lahir dalam baris yang kaku.&rdquo;
              </h2>
              <p className="text-sm sm:text-base text-[#C9C6BE] leading-relaxed max-w-[60ch]">
                Ketik seperti dokumen. Coret seperti buku sketsa. Tata gambar dan tabel sebebas mungkin. Simpan terkunci di database.
              </p>
            </div>

            {/* Four Engraved Pillars */}
            <dl className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-white/12">
              <div className="space-y-2">
                <dt className="font-classical-caps text-xs tracking-[0.18em] text-[#F0A830] font-semibold">
                  I · ENKRIPSI AES-256
                </dt>
                <dd className="text-sm text-[#E7E4DC] leading-relaxed">
                  Kunci turunan HKDF unik untuk setiap akun. Bahkan di sisi database, catatanmu hanya tampak sebagai sandi acak.
                </dd>
              </div>
              <div className="space-y-2">
                <dt className="font-classical-caps text-xs tracking-[0.18em] text-[#F0A830] font-semibold">
                  II · SKALA 8 TITIK
                </dt>
                <dd className="text-sm text-[#E7E4DC] leading-relaxed">
                  Tarik 4 sudut melingkar atau 4 sisi pil pada gambar, tabel, kotak teks, maupun kelompok objek terpilih secara bersamaan.
                </dd>
              </div>
              <div className="space-y-2">
                <dt className="font-classical-caps text-xs tracking-[0.18em] text-[#F0A830] font-semibold">
                  III · MULTIPLAYER REALTIME
                </dt>
                <dd className="text-sm text-[#E7E4DC] leading-relaxed">
                  Sinkron otomatis lintas browser. Bagikan satu tautan agar rekan bisa membaca atau menyunting bersama secara langsung.
                </dd>
              </div>
              <div className="space-y-2">
                <dt className="font-classical-caps text-xs tracking-[0.18em] text-[#F0A830] font-semibold">
                  IV · EKSPOR PDF VEKTOR
                </dt>
                <dd className="text-sm text-[#E7E4DC] leading-relaxed">
                  Cetak langsung menjadi PDF tajam dengan teks tetap bisa diseleksi, stabilo warna utuh, dan tanpa elemen toolbar.
                </dd>
              </div>
            </dl>
          </div>

          <GreekMeanderBorder className="text-[#F0A830]/35" height={14} />
        </section>

        {/* SECTION 3: INTERACTIVE TOOLBAR PLAYGROUND + OPEN SOURCE GITHUB */}
        <section className="w-full max-w-[1260px] mx-auto px-4 sm:px-8 py-16 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Interactive Dockable Toolbar Sandbox (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-classical-caps text-xs tracking-[0.16em] font-semibold text-[var(--text-primary)]">
                UJI POSISI TOOLBAR
              </p>
              <div
                role="group"
                aria-label="Uji posisi toolbar"
                className="inline-flex items-center gap-1 p-1 rounded-[9px] bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-xs"
              >
                {(
                  [
                    { id: 'left', label: 'Kiri' },
                    { id: 'right', label: 'Kanan' },
                    { id: 'top', label: 'Atas' },
                    { id: 'bottom', label: 'Bawah' },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={demoDock === d.id}
                    onClick={() => setDemoDock(d.id)}
                    className={`px-2.5 h-7 rounded-[6px] font-semibold transition-colors ${
                      demoDock === d.id
                        ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative h-[270px] rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] shadow-[var(--shadow-float)] overflow-hidden p-5 flex items-center justify-center">
              <div
                className="w-[72%] h-[78%] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 flex flex-col justify-between"
                style={getPreviewPaperStyle('lines')}
              >
                <div className="space-y-2">
                  <div className="h-3.5 w-40 rounded bg-[var(--text-primary)]/18" />
                  <div className="h-2.5 w-full rounded bg-[var(--text-secondary)]/15" />
                  <div className="h-2.5 w-4/5 rounded bg-[var(--text-secondary)]/15" />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                  <span>Kanvas tetap lapang</span>
                  <span className="text-[var(--accent)] font-semibold">
                    Posisi: {demoDock.toUpperCase()}
                  </span>
                </div>
              </div>

              <div
                aria-hidden="true"
                className={`absolute flex items-center gap-1 p-1.5 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--accent)]/45 shadow-[var(--shadow-popover)] transition-all duration-300 ${
                  demoDock === 'left'
                    ? 'left-3 top-1/2 -translate-y-1/2 flex-col'
                    : demoDock === 'right'
                      ? 'right-3 top-1/2 -translate-y-1/2 flex-col'
                      : demoDock === 'top'
                        ? 'top-3 left-1/2 -translate-x-1/2 flex-row'
                        : 'bottom-3 left-1/2 -translate-x-1/2 flex-row'
                }`}
              >
                <span className="w-7 h-7 rounded-[7px] bg-[var(--accent)] text-[var(--text-on-accent)] inline-flex items-center justify-center">
                  <CursorIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--text-primary)] inline-flex items-center justify-center">
                  <PenIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--text-secondary)] inline-flex items-center justify-center">
                  <EraserIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--text-secondary)] inline-flex items-center justify-center">
                  <HighlighterIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--text-secondary)] inline-flex items-center justify-center">
                  <ShapesIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--accent)] inline-flex items-center justify-center">
                  <TableIcon size={13} />
                </span>
                <span className="w-7 h-7 rounded-[7px] text-[var(--accent)] inline-flex items-center justify-center">
                  <ImageIcon size={13} />
                </span>
              </div>
            </div>
          </div>

          {/* Classical Thinker's Notes (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            <h2 className="font-classical-display text-3xl sm:text-[36px] font-bold tracking-[-0.02em] leading-[1.1] text-[var(--text-primary)]">
              Alat mengikuti gerak tanganmu, bukan sebaliknya.
            </h2>

            <ul className="space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed">
              <li className="border-l-2 border-[var(--accent)] pl-3.5">
                <strong className="text-[var(--text-primary)] font-semibold block">
                  Pustaka pohon bersarang
                </strong>
                Susun folder kuliah, riset, dan sub-topik dengan garis cabang vertikal serta drag-and-drop tanpa jeda.
              </li>
              <li className="border-l-2 border-[var(--border-control)] pl-3.5">
                <strong className="text-[var(--text-primary)] font-semibold block">
                  Presisi di desktop maupun layar sentuh
                </strong>
                Cubit dua jari untuk memperbesar dan menggeser dua arah bebas tanpa pernah meninggalkan coretan nyasar saat pena aktif.
              </li>
              <li className="border-l-2 border-[var(--border-control)] pl-3.5">
                <strong className="text-[var(--text-primary)] font-semibold block">
                  Kode terbuka MIT, arsip tetap rahasia
                </strong>
                Seluruh mekanisme keamanan bisa diaudit publik, sementara setiap lembar catatan tetap terenkripsi sebelum masuk database.
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => scrollToAuth('register')}
                className="min-h-[44px] px-5 rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--text-on-accent)] text-sm font-semibold transition-colors"
              >
                Mulai Mencatat Gratis
              </button>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[10px] border border-[var(--border-control)] hover:bg-[var(--bg-hover)] text-sm font-semibold text-[var(--text-primary)] transition-colors"
              >
                <GitHubIcon size={16} />
                <span>Lihat di GitHub</span>
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Classical Engraved Colophon Footer */}
      <footer className="w-full bg-[var(--bg-sidebar)]/60 border-t border-[var(--border-subtle)]">
        <div className="max-w-[1260px] mx-auto px-4 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hudsnotes-icon.png"
              alt="HudsNotes"
              width={22}
              height={22}
              className="w-5.5 h-5.5 rounded-[5px]"
            />
            <span className="font-classical-caps font-bold tracking-[0.14em] text-[var(--text-primary)]">
              HUDSNOTES
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-classical-display italic text-sm text-[var(--accent)]">
              Kebebasan mencatat.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span>Open Source MIT · AES-256-GCM</span>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
            >
              <GitHubIcon size={14} />
              <span>Humdiess/Huds-Notes</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
