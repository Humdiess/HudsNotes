# HudsNotes Design Contract

> Reading this as: personal cross-platform notepad and freeform sketch workspace for daily fast capture, in an Apple iOS 26 / macOS 26 inspired warm paper aesthetic, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

## Design Dials

- **ENERGY 1 (Calm)**: Writing and thinking come first. Chrome stays quiet and out of the way so the canvas never feels like an airplane cockpit.
- **RHYTHM 2 (Balanced)**: Clear structural contrast between the compact, scannable left note list and the generous, open writing and sketching canvas on the right.
- **MOTION 1 (Tactile & Subtle)**: Crisp state transitions (120ms to 180ms ease-out) on hover, press, drawer open, and modal open. Zero endless loops or decorative bounce. All non-essential motion stops under `prefers-reduced-motion: reduce`.

## Palette (2 Core Neutrals + 1 Deliberate Accent)

All text pairings verified >= 4.5:1 (WCAG AA) and non-text UI boundaries >= 3.0:1.

### Light Mode ("Kertas")
- Canvas (`--bg-canvas`): `#FAF9F6` (Warm Alabaster Paper, easier on eyes than stark `#FFFFFF`)
- Sidebar (`--bg-sidebar`): `#F2F0EB` (Soft Stone Paper, separates navigation from active writing sheet)
- Elevated / Floating Bar (`--bg-elevated`): `#FFFFFF` / translucent `rgba(255, 255, 255, 0.86)`
- Active Selection (`--bg-active`): `#E6E2D8`
- Primary Ink (`--text-primary`): `#1C1C1E` (16.16:1 on canvas)
- Secondary Ink (`--text-secondary`): `#575652` (6.98:1 on canvas, 6.45:1 on sidebar)
- Subtle Divider (`--border-subtle`): `#DFDCD4`
- Interactive Control Border (`--border-control`): `#858178` (3.69:1 on canvas)
- Deliberate Accent (`--accent`): `#9A5400` (Warm Amber Ochre: 5.48:1 text on canvas, 5.77:1 white text on accent button)
- Destructive (`--danger`): `#B8251A` (6.01:1 on canvas)

### Dark Mode ("Malam")
- Canvas (`--bg-canvas`): `#141416`
- Sidebar (`--bg-sidebar`): `#1C1C1F`
- Elevated / Floating Bar (`--bg-elevated`): `#252529` / translucent `rgba(37, 37, 41, 0.86)`
- Active Selection (`--bg-active`): `#2E2E34`
- Primary Ink (`--text-primary`): `#F5F5F7` (16.90:1 on canvas)
- Secondary Ink (`--text-secondary`): `#A9A9B0` (7.88:1 on canvas, 7.28:1 on sidebar)
- Subtle Divider (`--border-subtle`): `#2F2F36`
- Interactive Control Border (`--border-control`): `#6E6E78` (3.65:1 on canvas)
- Deliberate Accent (`--accent`): `#F0A830` (9.07:1 text on canvas; dark `#141416` ink on accent buttons = 9.07:1)
- Destructive (`--danger`): `#FF756B` (7.02:1 on canvas)

## Typography

- **UI & Writing (`--font-sans`)**: `-apple-system, BlinkMacSystemFont, "SF Pro Text", var(--font-jakarta), system-ui, sans-serif`. Uses native Apple SF Pro on iOS/macOS and Plus Jakarta Sans on Windows/Android for crisp, warm legibility without falling back to generic Inter.
- **Tables & Excalidraw Sketches (`--font-comic`)**: `var(--font-comic-neue), "Comic Sans MS", "Comic Sans", cursive`. Explicitly requested by the owner so tables and hand-drawn diagrams feel relaxed, personal, and notebook-like (with a 1-click switch to crisp sans for tables whenever desired).
- **Code Blocks (`--font-mono`)**: `ui-monospace, "SF Mono", monospace`, restricted strictly to inline code and code blocks.

## Purpose-Gate Decisions (R-31)

- **Lightweight Translucent Chrome (R-10)**: `backdrop-filter: blur(18px) saturate(160%)` applied strictly to 2 floating surfaces (the floating editor action bar and modal/command palette backdrop), delivering an Apple iOS 26 / macOS 26 lightweight material feel without heavy WebGL2 shaders. Sidebar and writing canvas stay solid.
- **Border Radius Hierarchy (R-11)**: `20px` on floating sheets/modals, `14px` on floating toolbar pill and note cards, `10px` on buttons and sidebar rows, `6px` on inline code/chips. Not everything is pill-shaped.
- **Elevation Shadows (R-12)**: Flat surfaces by default; subtle elevation shadow reserved strictly for floating toolbar, popovers, slash menu, and command palette so elevated layers read clearly above scrolling notes.
- **Custom SVG Icons (R-04)**: Hand-authored minimal geometric SVG icons (`1.75px` rounded stroke, SF-Symbol rhythm) rather than stock Lucide icons; zero decorative emoji or sparkle/AI icons.
- **Identity Motif**: Warm notebook paper tone + single Amber Ochre bookmark accent + optional Comic-styled hand-inked tables and RoughJS Excalidraw-like sketches.
- **Responsive Reflow (R-03)**: Three deliberate states: phone (`< 768px`, slide-over sidebar sheet with labeled trigger and bottom-safe floating dock), tablet (`768px to 1099px`, collapsible compact 260px rail), desktop (`>= 1100px`, 288px sidebar + spacious centered 760px writing measure or wide canvas for sketches).
