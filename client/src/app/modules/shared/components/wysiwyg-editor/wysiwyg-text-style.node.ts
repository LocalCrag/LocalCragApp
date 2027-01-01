import {
  type DOMConversion,
  type DOMConversionOutput,
  ElementNode,
  $isTextNode,
} from 'lexical';

/** The format tags the editor writes, which carry the color of formatted text. */
const FORMAT_TAGS: Record<string, 'bold' | 'italic' | 'underline'> = {
  B: 'bold',
  EM: 'italic',
  I: 'italic',
  STRONG: 'bold',
  U: 'underline',
};

/**
 * Registered only so pasted and stored `<span style="color: …">` keeps its
 * text color. Lexical's built-in span importer reads bold and italic, not color.
 * The same holds for `<strong>`, `<em>` and the other format tags, which is
 * where the editor writes the color of bold and italic text.
 */
export class WysiwygTextStyleNode extends ElementNode {
  override $config() {
    return this.config('wysiwyg-text-style', {
      extends: ElementNode,
      importDOM: {
        span: () => ({
          conversion: $convertColorSpan,
          priority: 1 as const,
        }),
        b: $coloredFormatTag,
        em: $coloredFormatTag,
        i: $coloredFormatTag,
        strong: $coloredFormatTag,
        u: $coloredFormatTag,
      },
    });
  }

  override createDOM(): HTMLElement {
    return document.createElement('span');
  }

  override updateDOM(): boolean {
    return false;
  }
}

/** Leaves a format tag without a color to Lexical's own importer. */
function $coloredFormatTag(domNode: HTMLElement): DOMConversion | null {
  return domNode.style.color
    ? { conversion: $convertColorSpan, priority: 1 as const }
    : null;
}

function $convertColorSpan(domNode: HTMLElement): DOMConversionOutput {
  const color = domNode.style.color;
  const format = FORMAT_TAGS[domNode.nodeName];
  const weight = format === 'bold' ? 'bold' : domNode.style.fontWeight;
  const italic = format === 'italic' || domNode.style.fontStyle === 'italic';
  const underline =
    format === 'underline' ||
    domNode.style.textDecoration.includes('underline');
  return {
    forChild: (lexicalNode) => {
      if (!$isTextNode(lexicalNode)) {
        return lexicalNode;
      }
      if (
        (weight === 'bold' || weight === '700') &&
        !lexicalNode.hasFormat('bold')
      ) {
        lexicalNode.toggleFormat('bold');
      }
      if (italic && !lexicalNode.hasFormat('italic')) {
        lexicalNode.toggleFormat('italic');
      }
      if (underline && !lexicalNode.hasFormat('underline')) {
        lexicalNode.toggleFormat('underline');
      }
      if (color) {
        const current = lexicalNode.getStyle();
        lexicalNode.setStyle(
          current
            ? `${current.replace(/;?\s*$/, '')}; color: ${color}`
            : `color: ${color}`,
        );
      }
      return lexicalNode;
    },
    node: null,
  };
}
