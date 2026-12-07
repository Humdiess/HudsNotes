import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function IconBase({
  size = 18,
  children,
  className = '',
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

export function BrandNibIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 19L19 5" />
      <path d="M12.5 5.5L18.5 11.5L14 19L5 19L5 10L12.5 5.5Z" />
      <circle cx="11.5" cy="12.5" r="1.1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 5v14M5 12h14" />
    </IconBase>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </IconBase>
  );
}

export function SidebarIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M9.5 4.5v15" />
    </IconBase>
  );
}

export function PinIcon({ filled = false, ...props }: IconProps & { filled?: boolean }) {
  return (
    <IconBase {...props}>
      <path
        d="M9 4.5h6l-1 5 3 3v1.5H7V12.5l3-3-1-5Z"
        fill={filled ? 'currentColor' : 'none'}
      />
      <path d="M12 14v5.5" />
    </IconBase>
  );
}

export function SketchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 18.5c2.5-1 4-4 6.5-4s3 3 5.5 3c1.5 0 2.8-.8 4-2" />
      <path d="M14.5 4.5l5 5-8.5 8.5H6v-5l8.5-8.5Z" />
    </IconBase>
  );
}

export function TableIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15" />
    </IconBase>
  );
}

export function ImageIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="8.75" cy="9.25" r="1.4" />
      <path d="M4.5 17l4.5-4.5 3.2 3.2 2.5-2.5L19.5 18" />
    </IconBase>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.5 4.5h5" />
      <path d="M6.5 7l.8 11.5a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
      <path d="M10 10.5v5.5M14 10.5v5.5" />
    </IconBase>
  );
}

export function RestoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 10a7 7 0 1 1 2.2 5.2" />
      <path d="M5 5.5V10h4.5" />
    </IconBase>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </IconBase>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M18.5 14.5A6.8 6.8 0 0 1 9.5 5.5a6.8 6.8 0 1 0 9 9Z" />
    </IconBase>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </IconBase>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </IconBase>
  );
}

export function EyeOffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3 3l18 18" />
      <path d="M10.5 6.3A9.5 9.5 0 0 1 12 6c6 0 9.5 6 9.5 6a16.8 16.8 0 0 1-3.1 3.9" />
      <path d="M6.4 8.3A16 16 0 0 0 2.5 12s3.5 6 9.5 6a9.6 9.6 0 0 0 3.7-.7" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </IconBase>
  );
}

export function ChecklistIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="5" width="5" height="5" rx="1.2" />
      <path d="M12.5 7.5h7.5M12.5 16.5h7.5" />
      <path d="M4.5 16.5l1.6 1.6 3.2-3.4" />
    </IconBase>
  );
}

export function BulletListIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="5.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="5.5" cy="16.5" r="1.2" fill="currentColor" stroke="none" />
      <path d="M9.5 7.5h10M9.5 12h10M9.5 16.5h10" />
    </IconBase>
  );
}

export function QuoteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5.5 7.5h4.5v5.5a3 3 0 0 1-3 3H6" />
      <path d="M14 7.5h4.5v5.5a3 3 0 0 1-3 3h-1" />
    </IconBase>
  );
}

export function CodeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5" />
    </IconBase>
  );
}

export function UndoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M8.5 7.5L4.5 11.5l4 4" />
      <path d="M5 11.5h9.5a4.5 4.5 0 1 1 0 9H12" />
    </IconBase>
  );
}

export function RedoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 7.5l4 4-4 4" />
      <path d="M19 11.5H9.5a4.5 4.5 0 1 0 0 9H12" />
    </IconBase>
  );
}

export function ExpandIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6" />
    </IconBase>
  );
}

export function CollapseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 10h5V5M10 14H5v5M19 5l-5 5M5 19l5-5" />
    </IconBase>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4.5v10.5M8 11.5l4 4 4-4" />
      <path d="M5 18.5h14" />
    </IconBase>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M5.5 15.5H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h9A1.5 1.5 0 0 1 15.5 5v.5" />
    </IconBase>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="6" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.35" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function CommandIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M7.5 16.5A2.5 2.5 0 1 1 10 19v-14a2.5 2.5 0 1 0-2.5 2.5h9A2.5 2.5 0 1 0 14 5v14a2.5 2.5 0 1 1 2.5-2.5h-9Z" />
    </IconBase>
  );
}

export function FocusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 9V5.5A1 1 0 0 1 5.5 4.5H9M15 4.5h3.5a1 1 0 0 1 1 1V9M19.5 15v3.5a1 1 0 0 1-1 1H15M9 19.5H5.5a1 1 0 0 1-1-1V15" />
    </IconBase>
  );
}

/* Sketch Canvas Tool Icons */
export function CursorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 4.5l11.5 6.8-5.3 1.4-2.1 5.3L6 4.5Z" />
    </IconBase>
  );
}

export function PenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M16.5 4.5l3 3-10.5 10.5-4.5 1.5 1.5-4.5L16.5 4.5Z" />
    </IconBase>
  );
}

export function HighlighterIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14.5 4.5l5 5-8.5 8.5-4.5.5-.5-4.5 8.5-9.5Z" />
      <path d="M4 20h16" />
    </IconBase>
  );
}

export function RectIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4.5" y="5.5" width="15" height="13" rx="2" />
    </IconBase>
  );
}

export function EllipseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <ellipse cx="12" cy="12" rx="8" ry="6.5" />
    </IconBase>
  );
}

export function DiamondIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4L20 12L12 20L4 12Z" />
    </IconBase>
  );
}

export function ArrowIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 19L19 5M12 5h7v7" />
    </IconBase>
  );
}

export function LineIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 19L19 5" />
    </IconBase>
  );
}

export function TextToolIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 6.5h14M12 6.5v12M9 18.5h6" />
    </IconBase>
  );
}

export function EraserIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14.5 5.5l5 5-7.5 7.5H7.5l-3-3 10-9.5Z" />
      <path d="M12 18h8" />
    </IconBase>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z" />
    </IconBase>
  );
}

export function FolderPlusIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z" />
      <path d="M12 11v5M9.5 13.5h5" />
    </IconBase>
  );
}

export function EditPencilIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 5.5l3 3-9.5 9.5H6v-3l9.5-9.5Z" />
    </IconBase>
  );
}

export function ShapesIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="11.5" width="7.5" height="7.5" rx="1.5" />
      <circle cx="16.5" cy="7.5" r="3.5" />
      <path d="M15 14l5 5M20 14l-5 5" />
    </IconBase>
  );
}

export function GripIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="16" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="16" r="1" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function TypeCursorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9 5h6M9 19h6M12 5v14" />
    </IconBase>
  );
}

export function DockLayoutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M7.5 16h9" />
    </IconBase>
  );
}

export function ShareIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="18" cy="5.5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="18.5" r="2.5" />
      <path d="M8.3 10.8l7.4-4.1M8.3 13.2l7.4 4.1" />
    </IconBase>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 18.5c0-2.8 2.4-4.5 5.5-4.5s5.5 1.7 5.5 4.5" />
      <circle cx="16.5" cy="9.5" r="2.2" />
      <path d="M16.5 14.2c2.1.2 4 1.5 4 4.3" />
    </IconBase>
  );
}

export function ShieldLockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5l7 3v5.5c0 4.2-2.9 7.6-7 8.8-4.1-1.2-7-4.6-7-8.8V6.5l7-3Z" />
      <path d="M9.5 12l1.8 1.8L15 10" />
    </IconBase>
  );
}

export function PdfIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 3.5h8l4 4v13H6v-17Z" />
      <path d="M14 3.5v4h4" />
      <path d="M9 14h6M9 17h4" />
    </IconBase>
  );
}

export function HandPanIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M18 11V6a1.5 1.5 0 0 0-3 0v4" />
      <path d="M15 9V4.5a1.5 1.5 0 0 0-3 0V10" />
      <path d="M12 9.5V5.5a1.5 1.5 0 0 0-3 0V12" />
      <path d="M9 12V9a1.5 1.5 0 0 0-3 0v5.5a6 6 0 0 0 12 0V11a1.5 1.5 0 0 0-3 0" />
    </IconBase>
  );
}

export function LogOutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15 4.5h3.5a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M10 16.5L14.5 12 10 7.5" />
      <path d="M14.5 12H4" />
    </IconBase>
  );
}

export function MarkerTipIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15.5 3.5l5 5-9.5 9.5-5.5 1.5 1.5-5.5 8.5-10.5Z" />
      <path d="M12.5 6.5l5 5" />
      <path d="M4 20.5h7" strokeWidth={2.2} />
    </IconBase>
  );
}

export function PencilTipIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M16.5 3.5l4 4L8 20H4v-4L16.5 3.5Z" />
      <path d="M14 6l4 4" />
      <path d="M5.5 18.5l2-2" />
    </IconBase>
  );
}

export function StabilizerIcon({
  level = 'soft',
  ...props
}: IconProps & { level?: 'off' | 'soft' | 'strong' }) {
  return (
    <IconBase {...props}>
      {level === 'off' ? (
        <>
          <path d="M3.5 15l4-5 3.5 4 4.5-6 5 4" />
          <circle cx="19.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </>
      ) : level === 'soft' ? (
        <>
          <path d="M3.5 16c3.5-8 6.5-8 8.5 0s5 4 8.5-6" />
          <circle cx="12" cy="14" r="1.5" fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          <path d="M3.5 15.5C7 7 17 7 20.5 15.5" strokeWidth={2} />
          <circle cx="12" cy="8.5" r="1.7" fill="currentColor" stroke="none" />
        </>
      )}
    </IconBase>
  );
}

export function EraserPartialIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 16.5c2.2-2.2 4.2-3 6-3" />
      <path d="M15.5 13.5c1.5 0 3 .8 4.5 2.5" />
      <circle cx="12.5" cy="13.5" r="3" strokeDasharray="2.2 1.8" />
      <path d="M10.5 6.5l5 5" />
    </IconBase>
  );
}

export function EraserWholeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 17c3.5-4.5 7-6.5 14-8" strokeDasharray="2.5 2.5" opacity="0.55" />
      <path d="M8 8l8 8M16 8l-8 8" strokeWidth={2} />
    </IconBase>
  );
}

export function LassoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path
        d="M11.5 5.5c4.5 0 8 2.4 8 5.5s-3.5 5.5-8 5.5-7.5-2.2-7.5-5.5 3-5.5 7.5-5.5Z"
        strokeDasharray="3 2.5"
      />
      <circle cx="8" cy="16.5" r="1.8" />
      <path d="M9 18c1.2 1.4 3 1.8 4.5 1.5" />
    </IconBase>
  );
}

export function MarqueeBoxIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" strokeDasharray="3.2 2.4" />
      <circle cx="4.5" cy="4.5" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19.5" cy="19.5" r="1.3" fill="currentColor" stroke="none" />
    </IconBase>
  );
}

export function SelectAllIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4.5 8.5V6a1.5 1.5 0 0 1 1.5-1.5h2.5" />
      <path d="M15.5 4.5H18A1.5 1.5 0 0 1 19.5 6v2.5" />
      <path d="M19.5 15.5V18a1.5 1.5 0 0 1-1.5 1.5h-2.5" />
      <path d="M8.5 19.5H6A1.5 1.5 0 0 1 4.5 18v-2.5" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1.2" />
    </IconBase>
  );
}

export function ShapeFillIcon({
  filled = false,
  ...props
}: IconProps & { filled?: boolean }) {
  return (
    <IconBase {...props}>
      <rect
        x="4.5"
        y="4.5"
        width="15"
        height="15"
        rx="3"
        fill={filled ? 'currentColor' : 'none'}
        fillOpacity={filled ? 0.35 : 0}
      />
    </IconBase>
  );
}

export function RenderStyleIcon({
  sketch = true,
  ...props
}: IconProps & { sketch?: boolean }) {
  return (
    <IconBase {...props}>
      {sketch ? (
        <>
          <path d="M4 15.5c2-4 4 4 6 0s4 4 6 0 2.5 2 4-1" />
          <path d="M4.5 9c3-1.2 6.5.8 10-.5 2-.7 3.8-.3 5 .5" opacity="0.6" />
        </>
      ) : (
        <>
          <rect x="4.5" y="5.5" width="15" height="13" rx="2" />
          <path d="M4.5 12h15" opacity="0.55" />
        </>
      )}
    </IconBase>
  );
}

export function ClearHighlightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="7" />
      <path d="M7.5 16.5l9-9" />
    </IconBase>
  );
}

export function GitHubIcon({
  size = 18,
  className = '',
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
      />
    </svg>
  );
}

export function UnlockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
      <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 6.7-1.4" />
    </IconBase>
  );
}

export function LayerUpIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4.5l7.5 4.2L12 13 4.5 8.7 12 4.5Z" />
      <path d="M5 13.5L12 17.5l7-4" opacity="0.55" />
      <path d="M12 9.5V6.5M10.3 8l1.7-1.7L13.7 8" />
    </IconBase>
  );
}

export function LayerDownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 6.5l7.5 4.2L12 15 4.5 10.7 12 6.5Z" opacity="0.55" />
      <path d="M5 15.5L12 19.5l7-4" />
      <path d="M12 11.5v3M10.3 13l1.7 1.7 1.7-1.7" />
    </IconBase>
  );
}

export function MathSigmaIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M18 6.5V5H6.5l6 7-6 7H18v-1.5" />
    </IconBase>
  );
}

export function AlignLeftIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6.5h16M4 11h11M4 15.5h14M4 20h9" />
    </IconBase>
  );
}

export function AlignCenterIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6.5h16M6.5 11h11M5 15.5h14M7.5 20h9" />
    </IconBase>
  );
}

export function AlignRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6.5h16M9 11h11M6 15.5h14M11 20h9" />
    </IconBase>
  );
}

export function AlignJustifyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 6.5h16M4 11h16M4 15.5h16M4 20h16" />
    </IconBase>
  );
}

export function RotateIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4.2h-4.2" />
    </IconBase>
  );
}

export function SplitScreenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M12 4.5v15" />
    </IconBase>
  );
}

