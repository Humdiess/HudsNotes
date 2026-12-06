import type { SketchScene, TableStyle, UnifiedNoteDoc } from '@/types/note';
import { DEFAULT_EMPTY_PROSEMIRROR } from '@/lib/validation';

export interface NoteTemplate {
  id: string;
  label: string;
  description: string;
  title: string;
  tableStyle: TableStyle;
  content: UnifiedNoteDoc;
}

export function createEmptySketchScene(): SketchScene {
  return {
    version: 1,
    paper: 'dots',
    renderStyle: 'sketch',
    elements: [],
  };
}

export function getTodayIndonesianDate(): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

export function getTemplates(): NoteTemplate[] {
  const today = getTodayIndonesianDate();

  return [
    {
      id: 'blank',
      label: 'Catatan kosong',
      description: 'Kertas polos siap ketik bebas dan langsung coret di atasnya.',
      title: '',
      tableStyle: 'comic',
      content: {
        type: 'unified-v1',
        paper: 'blank',
        renderStyle: 'sketch',
        baseDoc: DEFAULT_EMPTY_PROSEMIRROR,
        strokes: [],
        textBoxes: [],
        images: [],
        tables: [],
        minHeight: 780,
      },
    },
    {
      id: 'sketch',
      label: 'Kertas coretan & diagram',
      description: 'Kertas bertitik siap coret, taruh teks bebas, dan diagram Excalidraw.',
      title: `Coretan ${today}`,
      tableStyle: 'comic',
      content: {
        type: 'unified-v1',
        paper: 'dots',
        renderStyle: 'sketch',
        baseDoc: DEFAULT_EMPTY_PROSEMIRROR,
        strokes: [],
        textBoxes: [],
        images: [],
        tables: [],
        minHeight: 820,
      },
    },
    {
      id: 'todo',
      label: 'Daftar tugas harian',
      description: 'Checklist ringkas dengan tabel Comic Sans yang bisa dicoret.',
      title: `Tugas ${today}`,
      tableStyle: 'comic',
      content: {
        type: 'unified-v1',
        paper: 'lines',
        renderStyle: 'sketch',
        baseDoc: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Fokus hari ini' }],
            },
            {
              type: 'taskList',
              content: [
                {
                  type: 'taskItem',
                  attrs: { checked: false },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Tugas utama pertama' }],
                    },
                  ],
                },
                {
                  type: 'taskItem',
                  attrs: { checked: false },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Tugas lanjutan' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        strokes: [],
        textBoxes: [],
        images: [],
        tables: [
          {
            id: 'tpl-todo-table',
            x: 24,
            y: 230,
            width: 560,
            style: 'comic',
            rows: [
              ['Waktu', 'Agenda', 'Status'],
              ['09:00', '', ''],
              ['13:00', '', ''],
            ],
          },
        ],
        minHeight: 780,
      },
    },
    {
      id: 'meeting',
      label: 'Catatan rapat',
      description: 'Agenda, poin penting, dan tabel tindak lanjut.',
      title: `Rapat ${today}`,
      tableStyle: 'comic',
      content: {
        type: 'unified-v1',
        paper: 'blank',
        renderStyle: 'sketch',
        baseDoc: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2 },
              content: [{ type: 'text', text: 'Poin pembahasan' }],
            },
            {
              type: 'bulletList',
              content: [
                {
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Topik 1' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        strokes: [],
        textBoxes: [],
        images: [],
        tables: [
          {
            id: 'tpl-meeting-table',
            x: 24,
            y: 210,
            width: 580,
            style: 'comic',
            rows: [
              ['Aksi', 'PIC', 'Target'],
              ['', '', ''],
            ],
          },
        ],
        minHeight: 780,
      },
    },
  ];
}
