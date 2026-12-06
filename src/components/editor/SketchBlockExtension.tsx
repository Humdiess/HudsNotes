'use client';

import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { SketchCanvas } from '@/components/sketch/SketchCanvas';
import { createEmptySketchScene } from '@/lib/templates';
import type { SketchScene } from '@/types/note';

function SketchNodeView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const rawScene = node.attrs.scene as SketchScene | undefined;
  const scene: SketchScene =
    rawScene && rawScene.version === 1 ? rawScene : createEmptySketchScene();

  return (
    <NodeViewWrapper className="my-4" data-type="sketch-block">
      <SketchCanvas
        scene={scene}
        readOnly={!editor.isEditable}
        onChange={(nextScene) => updateAttributes({ scene: nextScene })}
        onRemoveBlock={editor.isEditable ? () => deleteNode() : undefined}
      />
    </NodeViewWrapper>
  );
}

export const SketchBlockExtension = Node.create({
  name: 'sketchBlock',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      height: {
        default: 380,
      },
      scene: {
        default: createEmptySketchScene(),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="sketch-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'sketch-block' })];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SketchNodeView);
  },
});
