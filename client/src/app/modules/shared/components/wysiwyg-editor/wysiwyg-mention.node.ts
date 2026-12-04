import {
  $applyNodeReplacement,
  DecoratorNode,
  type DOMConversionOutput,
  type DOMExportOutput,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical';
import {
  isMentionId,
  isMentionType,
  type MentionTarget,
  type MentionType,
} from './wysiwyg-mention';

/**
 * Atomic chip. Lexical deletes a decorator when backspace or delete is pressed
 * beside it. An inline element is left in place, so a mention could not be
 * removed from the keyboard.
 */
export class WysiwygMentionNode extends DecoratorNode<null> {
  __label: string;
  __mentionType: string;
  __mentionId: string;

  constructor(label = '', mentionType = 'line', mentionId = '', key?: NodeKey) {
    super(key);
    this.__label = label;
    this.__mentionType = mentionType;
    this.__mentionId = mentionId;
  }

  override $config() {
    return this.config('wysiwyg-mention', {
      extends: DecoratorNode,
      inline: true,
      importDOM: {
        button: (domNode: HTMLElement) => {
          if (!domNode.hasAttribute('data-mention-id')) {
            return null;
          }
          return {
            conversion: $convertMentionElement,
            priority: 1 as const,
          };
        },
      },
    });
  }

  override afterCloneFrom(prevNode: this): void {
    super.afterCloneFrom(prevNode);
    this.__label = prevNode.__label;
    this.__mentionType = prevNode.__mentionType;
    this.__mentionId = prevNode.__mentionId;
  }

  override createDOM(): HTMLElement {
    const button = mentionButton(
      this.__label,
      this.__mentionType,
      this.__mentionId,
    );
    // A focused button swallows backspace. The chip stays clickable.
    button.tabIndex = -1;
    return button;
  }

  override updateDOM(prevNode: this, dom: HTMLElement): boolean {
    if (prevNode.__label !== this.__label) {
      dom.textContent = this.__label;
    }
    return false;
  }

  override exportDOM(): DOMExportOutput {
    return {
      element: mentionButton(
        this.__label,
        this.__mentionType,
        this.__mentionId,
      ),
    };
  }

  override exportJSON() {
    return {
      ...super.exportJSON(),
      mentionId: this.__mentionId,
      mentionLabel: this.__label,
      mentionType: this.__mentionType,
    };
  }

  static override importJSON(
    serialized: SerializedLexicalNode,
  ): WysiwygMentionNode {
    const data = serialized as SerializedLexicalNode & {
      mentionId?: string;
      mentionLabel?: string;
      mentionType?: string;
    };
    return $createWysiwygMentionNode({
      id: data.mentionId ?? '',
      label: data.mentionLabel ?? '',
      type: (data.mentionType ?? 'line') as MentionType,
    });
  }

  override getTextContent(): string {
    return this.getLatest().__label;
  }

  override isInline(): true {
    return true;
  }

  getLabel(): string {
    return this.getLatest().__label;
  }

  getMentionType(): string {
    return this.getLatest().__mentionType;
  }

  getMentionId(): string {
    return this.getLatest().__mentionId;
  }
}

export function $createWysiwygMentionNode(
  target: MentionTarget,
): WysiwygMentionNode {
  return $applyNodeReplacement(
    new WysiwygMentionNode(target.label, target.type, target.id),
  );
}

export function $isWysiwygMentionNode(
  node: LexicalNode | null | undefined,
): node is WysiwygMentionNode {
  return node instanceof WysiwygMentionNode;
}

function mentionButton(
  label: string,
  mentionType: string,
  mentionId: string,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lc-wysiwyg-link lc-mention';
  button.textContent = label;
  button.spellcheck = false;
  button.contentEditable = 'false';
  button.setAttribute('data-mention-type', mentionType);
  button.setAttribute('data-mention-id', mentionId);
  return button;
}

function $convertMentionElement(domNode: HTMLElement): DOMConversionOutput {
  const mentionType = (domNode.getAttribute('data-mention-type') ?? '')
    .trim()
    .toLowerCase();
  const mentionId = (domNode.getAttribute('data-mention-id') ?? '').trim();
  const label = (domNode.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (!isMentionType(mentionType) || !isMentionId(mentionId) || !label) {
    return { node: null };
  }
  return {
    // The label lives on the node. Drop the element's text child so it is not
    // written out a second time.
    after: () => [],
    node: $createWysiwygMentionNode({
      id: mentionId,
      label,
      type: mentionType,
    }),
  };
}
