import { z } from 'zod';
import type {
  NoteContentDoc,
  ProseMirrorNode,
  UnifiedNoteDoc,
} from '@/types/note';

export const LoginSchema = z.object({
  email: z.string().trim().email('Masukkan alamat email yang valid.').max(160),
  password: z.string().min(1, 'Password wajib diisi.').max(256),
});

export const RegisterSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Nama minimal 2 karakter.')
    .max(50, 'Nama maksimal 50 karakter.'),
  email: z.string().trim().email('Masukkan alamat email yang valid.').max(160),
  password: z
    .string()
    .min(8, 'Password minimal 8 karakter.')
    .max(256, 'Password terlalu panjang.'),
});

export const ClaimLegacySchema = z.object({
  vaultPassword: z
    .string()
    .min(1, 'Masukkan password catatan lama untuk verifikasi pemilik.')
    .max(256),
});

export const UpdateShareSchema = z.object({
  permission: z.enum(['private', 'view', 'edit']),
  regenerateToken: z.boolean().optional().default(false),
});

export const ShareTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,48}$/, 'Link bagikan tidak valid.');

const ProseMirrorNodeSchema: z.ZodType<ProseMirrorNode> = z.lazy(() =>
  z.object({
    type: z.string().min(1).max(64),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(ProseMirrorNodeSchema).optional(),
    marks: z
      .array(
        z.object({
          type: z.string().min(1).max(64),
          attrs: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .optional(),
    text: z.string().optional(),
  })
);

const SketchPointSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const ShapeKindSchema = z.enum([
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

const SketchElementSchema = z.union([
  z.object({
    id: z.string().min(1).max(80),
    type: z.enum(['freehand', 'highlighter']),
    points: z.array(SketchPointSchema).max(20000),
    penPreset: z.enum(['pen', 'marker', 'pencil']).optional(),
    strokeColor: z.string().max(40),
    strokeWidth: z.number().min(0.5).max(40),
    opacity: z.number().min(0.05).max(1),
    seed: z.number(),
  }),
  z.object({
    id: z.string().min(1).max(80),
    type: ShapeKindSchema,
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    rotation: z.number().min(-360).max(360).optional(),
    fillColor: z.string().max(40).optional(),
    strokeColor: z.string().max(40),
    strokeWidth: z.number().min(0.5).max(40),
    opacity: z.number().min(0.05).max(1),
    seed: z.number(),
  }),
  z.object({
    id: z.string().min(1).max(80),
    type: z.literal('text'),
    x: z.number(),
    y: z.number(),
    text: z.string().max(5000),
    fontSize: z.number().min(10).max(96),
    fontFamily: z.enum(['comic', 'sans']),
    strokeColor: z.string().max(40),
    strokeWidth: z.number().min(0.5).max(40),
    opacity: z.number().min(0.05).max(1),
    seed: z.number(),
  }),
]);

const CanvasTextBoxSchema = z.object({
  id: z.string().min(1).max(80),
  x: z.number(),
  y: z.number(),
  width: z.number().min(40).max(1400),
  text: z.string().max(20000),
  fontFamily: z.enum(['comic', 'sans']),
  fontSize: z.number().min(10).max(96),
  color: z.string().max(40),
  zIndex: z.number().int().min(1).max(100).optional(),
  locked: z.boolean().optional(),
  rotation: z.number().min(-360).max(360).optional(),
});

const CanvasImageItemSchema = z.object({
  id: z.string().min(1).max(80),
  x: z.number(),
  y: z.number(),
  width: z.number().min(40).max(2000),
  height: z.number().min(32).max(2000),
  src: z.string().min(1).max(8_000_000),
  alt: z.string().max(300),
  zIndex: z.number().int().min(1).max(100).optional(),
  locked: z.boolean().optional(),
  rotation: z.number().min(-360).max(360).optional(),
});

const CanvasTableItemSchema = z.object({
  id: z.string().min(1).max(80),
  x: z.number(),
  y: z.number(),
  width: z.number().min(180).max(1400),
  style: z.enum(['comic', 'clean']),
  rows: z.array(z.array(z.string().max(2000)).max(20)).max(50),
  zIndex: z.number().int().min(1).max(100).optional(),
  locked: z.boolean().optional(),
  rotation: z.number().min(-360).max(360).optional(),
});

const UnifiedNoteDocSchema: z.ZodType<UnifiedNoteDoc> = z.object({
  type: z.literal('unified-v1'),
  paper: z.enum(['blank', 'dots', 'lines', 'grid']),
  renderStyle: z.enum(['sketch', 'clean']),
  baseDoc: ProseMirrorNodeSchema,
  strokes: z.array(SketchElementSchema).max(5000),
  textBoxes: z.array(CanvasTextBoxSchema).max(300),
  images: z.array(CanvasImageItemSchema).max(100),
  tables: z.array(CanvasTableItemSchema).max(60),
  minHeight: z.number().min(480).max(40000),
});

export const NoteContentSchema: z.ZodType<NoteContentDoc> = z.union([
  UnifiedNoteDocSchema,
  ProseMirrorNodeSchema,
]);

export const DEFAULT_EMPTY_PROSEMIRROR: ProseMirrorNode = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export const DEFAULT_EMPTY_DOC: UnifiedNoteDoc = {
  type: 'unified-v1',
  paper: 'blank',
  renderStyle: 'sketch',
  baseDoc: DEFAULT_EMPTY_PROSEMIRROR,
  strokes: [],
  textBoxes: [],
  images: [],
  tables: [],
  minHeight: 780,
};

export function normalizeToUnifiedDoc(doc: NoteContentDoc | null | undefined): UnifiedNoteDoc {
  if (!doc) return { ...DEFAULT_EMPTY_DOC };
  if (doc.type === 'unified-v1') {
    const unified = doc as UnifiedNoteDoc;
    return {
      type: 'unified-v1',
      paper: unified.paper ?? 'blank',
      renderStyle: unified.renderStyle ?? 'sketch',
      baseDoc: unified.baseDoc ?? DEFAULT_EMPTY_PROSEMIRROR,
      strokes: Array.isArray(unified.strokes) ? unified.strokes : [],
      textBoxes: Array.isArray(unified.textBoxes) ? unified.textBoxes : [],
      images: Array.isArray(unified.images) ? unified.images : [],
      tables: Array.isArray(unified.tables) ? unified.tables : [],
      minHeight: typeof unified.minHeight === 'number' ? unified.minHeight : 780,
    };
  }
  return {
    ...DEFAULT_EMPTY_DOC,
    baseDoc: doc as ProseMirrorNode,
  };
}

export const CreateFolderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama folder wajib diisi.')
    .max(60, 'Nama folder maksimal 60 karakter.'),
  parentId: z.string().uuid().nullable().optional().default(null),
});

export const UpdateFolderSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nama folder wajib diisi.')
      .max(60, 'Nama folder maksimal 60 karakter.')
      .optional(),
    parentId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.parentId !== undefined, {
    message: 'Sertakan nama atau parentId yang ingin diubah.',
  });

export const CreateNoteSchema = z.object({
  title: z.string().max(240).optional().default(''),
  folderId: z.string().uuid().nullable().optional().default(null),
  content: NoteContentSchema.optional().default(DEFAULT_EMPTY_DOC),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  isPinned: z.boolean().optional().default(false),
  tableStyle: z.enum(['comic', 'clean']).optional().default('comic'),
});

export const UpdateNoteSchema = z.object({
  title: z.string().max(240).optional(),
  folderId: z.string().uuid().nullable().optional(),
  content: NoteContentSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  isPinned: z.boolean().optional(),
  isTrashed: z.boolean().optional(),
  tableStyle: z.enum(['comic', 'clean']).optional(),
});

export const UpdateSharedNoteSchema = z.object({
  title: z.string().max(240).optional(),
  content: NoteContentSchema.optional(),
  tableStyle: z.enum(['comic', 'clean']).optional(),
});

export const ListNotesQuerySchema = z.object({
  filter: z.enum(['all', 'pinned', 'sketch', 'trash']).optional().default('all'),
  folderId: z.string().max(64).optional().default(''),
  q: z.string().max(160).optional().default(''),
  tag: z.string().max(40).optional().default(''),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const NoteIdSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'ID catatan tidak valid.'
  );

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export type VerifiedImageFormat = {
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  ext: 'png' | 'jpg' | 'webp' | 'gif';
};

export function detectImageFormatByMagicBytes(
  buffer: Uint8Array
): VerifiedImageFormat | null {
  if (buffer.length < 12) return null;

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return { mime: 'image/gif', ext: 'gif' };
  }

  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function extractDocSignals(doc: NoteContentDoc): {
  plainText: string;
  hasSketch: boolean;
  hasImage: boolean;
  inlineTags: string[];
} {
  const chunks: string[] = [];
  let hasSketch = false;
  let hasImage = false;

  function walkProseMirror(node: ProseMirrorNode) {
    if (node.type === 'sketchBlock') {
      hasSketch = true;
    }
    if (node.type === 'image') {
      hasImage = true;
    }
    if (
      (node.type === 'inlineMath' || node.type === 'blockMath') &&
      typeof node.attrs?.latex === 'string' &&
      node.attrs.latex.trim().length > 0
    ) {
      chunks.push(node.attrs.latex.trim());
    }
    if (typeof node.text === 'string' && node.text.length > 0) {
      chunks.push(node.text);
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walkProseMirror(child);
      }
      if (
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'listItem' ||
        node.type === 'taskItem' ||
        node.type === 'tableRow'
      ) {
        chunks.push('\n');
      }
    }
  }

  if (doc.type === 'unified-v1') {
    const unified = doc as UnifiedNoteDoc;
    walkProseMirror(unified.baseDoc);
    if (unified.strokes.length > 0) {
      hasSketch = true;
      for (const s of unified.strokes) {
        if ('text' in s && s.text) chunks.push(s.text);
      }
    }
    if (unified.images.length > 0) {
      hasImage = true;
    }
    for (const tb of unified.textBoxes) {
      if (tb.text.trim()) chunks.push(tb.text.trim());
    }
    for (const table of unified.tables) {
      for (const row of table.rows) {
        const line = row.filter(Boolean).join(' ');
        if (line.trim()) chunks.push(line.trim());
      }
    }
  } else {
    walkProseMirror(doc as ProseMirrorNode);
  }

  const plainText = chunks
    .join(' ')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const tagMatches = plainText.match(/(?:^|\s)#([a-zA-Z0-9_-]{2,30})\b/g) ?? [];
  const inlineTags = Array.from(
    new Set(
      tagMatches
        .map((m) => m.trim().slice(1).toLowerCase())
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 12);

  return { plainText, hasSketch, hasImage, inlineTags };
}

export function makeExcerpt(
  plainText: string,
  hasSketch: boolean,
  hasImage: boolean
): string {
  const cleaned = plainText.replace(/\s+/g, ' ').trim();
  if (cleaned.length > 0) {
    return cleaned.length > 110
      ? `${cleaned.slice(0, 110).trimEnd()}...`
      : cleaned;
  }
  if (hasSketch && hasImage) return 'Coretan dan gambar';
  if (hasSketch) return 'Coretan bebas';
  if (hasImage) return 'Berisi gambar';
  return 'Catatan kosong';
}
