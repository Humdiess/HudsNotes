export type TableStyle = 'comic' | 'clean';

export type SketchPaperStyle = 'blank' | 'dots' | 'lines' | 'grid';
export type SketchRenderStyle = 'sketch' | 'clean';
export type PenPreset = 'pen' | 'marker' | 'pencil';
export type StabilizerLevel = 'off' | 'soft' | 'strong';
export type EraserMode = 'partial' | 'stroke';
export type SelectMode = 'lasso' | 'box';

export type SketchShapeKind =
  | 'rect'
  | 'roundedRect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'heart'
  | 'callout'
  | 'line'
  | 'dashedLine'
  | 'arrow'
  | 'doubleArrow';

export type SketchPoint = {
  x: number;
  y: number;
};

export type SketchElementBase = {
  id: string;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
  seed: number;
};

export type SketchFreehandElement = SketchElementBase & {
  type: 'freehand' | 'highlighter';
  points: SketchPoint[];
  penPreset?: PenPreset;
};

export type SketchShapeElement = SketchElementBase & {
  type: SketchShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  fillColor?: string;
};

export type SketchTextElement = SketchElementBase & {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: 'comic' | 'sans';
};

export type SketchElement =
  | SketchFreehandElement
  | SketchShapeElement
  | SketchTextElement;

export interface SketchScene {
  version: 1;
  paper: SketchPaperStyle;
  renderStyle: SketchRenderStyle;
  elements: SketchElement[];
}

export interface CanvasTextBox {
  id: string;
  x: number;
  y: number;
  width: number;
  text: string;
  fontFamily: 'comic' | 'sans';
  fontSize: number;
  color: string;
  zIndex?: number;
  locked?: boolean;
  rotation?: number;
}

export interface CanvasImageItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  src: string;
  alt: string;
  zIndex?: number;
  locked?: boolean;
  rotation?: number;
}

export interface CanvasTableItem {
  id: string;
  x: number;
  y: number;
  width: number;
  style: TableStyle;
  rows: string[][];
  zIndex?: number;
  locked?: boolean;
  rotation?: number;
}

export interface ProseMirrorNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: ProseMirrorNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface UnifiedNoteDoc {
  type: 'unified-v1';
  paper: SketchPaperStyle;
  renderStyle: SketchRenderStyle;
  baseDoc: ProseMirrorNode;
  strokes: SketchElement[];
  textBoxes: CanvasTextBox[];
  images: CanvasImageItem[];
  tables: CanvasTableItem[];
  minHeight: number;
}

export type NoteContentDoc = UnifiedNoteDoc | ProseMirrorNode;

export type SharePermission = 'private' | 'view' | 'edit';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface CollaboratorPresence {
  clientId: string;
  name: string;
  color: string;
  isGuest: boolean;
}

export interface LiveCursorState {
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  updatedAt: number;
}

export interface FolderRecord {
  id: string;
  userId?: string | null;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
  noteCount?: number;
}

export interface NoteRecord {
  id: string;
  userId?: string | null;
  folderId: string | null;
  title: string;
  content: NoteContentDoc;
  plainText: string;
  tags: string[];
  isPinned: boolean;
  isTrashed: boolean;
  hasSketch: boolean;
  hasImage: boolean;
  tableStyle: TableStyle;
  shareToken: string | null;
  sharePermission: SharePermission;
  createdAt: string;
  updatedAt: string;
}

export interface NoteListItem {
  id: string;
  folderId: string | null;
  title: string;
  excerpt: string;
  tags: string[];
  isPinned: boolean;
  isTrashed: boolean;
  hasSketch: boolean;
  hasImage: boolean;
  tableStyle: TableStyle;
  shareToken?: string | null;
  sharePermission?: SharePermission;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedNotesResponse {
  data: NoteListItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  storageMode: 'supabase' | 'local';
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
