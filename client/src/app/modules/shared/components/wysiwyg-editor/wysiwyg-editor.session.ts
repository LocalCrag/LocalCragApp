import { $generateHtmlFromNodes, $generateNodesFromDOM } from '@lexical/html';
import { LinkNode, TOGGLE_LINK_COMMAND, $toggleLink } from '@lexical/link';
import { ListItemNode, ListNode, registerList } from '@lexical/list';
import { registerRichText, QuoteNode } from '@lexical/rich-text';
import { createEmptyHistoryState, registerHistory } from '@lexical/history';
import { mergeRegister } from '@lexical/utils';
import {
  $createParagraphNode,
  $getRoot,
  $isElementNode,
  COMMAND_PRIORITY_EDITOR,
  createEditor,
  TextNode,
  type LexicalEditor,
} from 'lexical';
import { sanitizeRichText } from '../../../../utility/rich-text-sanitizer';
import { normalizeWysiwygOutput } from './wysiwyg-html';
import {
  stripDisallowedTextStyle,
  stripFontSizeAndHeadings,
} from './wysiwyg-paste';
import { WysiwygImageNode } from './wysiwyg-image.node';
import { WysiwygMentionNode } from './wysiwyg-mention.node';
import { WysiwygTextStyleNode } from './wysiwyg-text-style.node';
import { WysiwygVideoNode } from './wysiwyg-video.node';

export function createWysiwygEditor(): LexicalEditor {
  return createEditor({
    namespace: 'LcWysiwyg',
    nodes: [
      QuoteNode,
      ListNode,
      ListItemNode,
      LinkNode,
      WysiwygMentionNode,
      WysiwygImageNode,
      WysiwygVideoNode,
      WysiwygTextStyleNode,
    ],
    onError: (error) => {
      console.error(error);
    },
    theme: {
      link: 'lc-wysiwyg-link',
      list: {
        listitem: 'lc-wysiwyg-li',
        ol: 'lc-wysiwyg-ol',
        ul: 'lc-wysiwyg-ul',
      },
      text: {
        bold: 'lc-wysiwyg-bold',
        italic: 'lc-wysiwyg-italic',
        underline: 'lc-wysiwyg-underline',
      },
    },
  });
}

export function registerWysiwygEditor(editor: LexicalEditor): () => void {
  return mergeRegister(
    registerRichText(editor),
    registerList(editor),
    registerHistory(editor, createEmptyHistoryState(), 300),
    editor.registerCommand(
      TOGGLE_LINK_COMMAND,
      (payload) => {
        $toggleLink(payload);
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    ),
    editor.registerNodeTransform(TextNode, (node) => {
      const style = node.getStyle();
      if (!style) {
        return;
      }
      const next = stripDisallowedTextStyle(style);
      if (next !== style) {
        node.setStyle(next);
      }
    }),
  );
}

export function readWysiwygHtml(editor: LexicalEditor): string {
  let html = '';
  editor.read(() => {
    html = normalizeWysiwygOutput($generateHtmlFromNodes(editor));
  });
  return html;
}

export function writeWysiwygHtml(editor: LexicalEditor, html: string): void {
  // Headings become paragraphs first, because the allowlist would drop them and lose the bold.
  // The allowlist then runs before Lexical sees the markup.
  const prepared = sanitizeRichText(stripFontSizeAndHeadings(html || ''));
  editor.update(
    () => {
      const root = $getRoot();
      root.clear();
      if (!prepared.trim()) {
        root.append($createParagraphNode());
        return;
      }
      const dom = new DOMParser().parseFromString(prepared, 'text/html');
      markInlineForImport(dom);
      const nodes = $generateNodesFromDOM(editor, dom);
      const blocks = groupTopLevelNodes(nodes);
      root.append(...(blocks.length > 0 ? blocks : [$createParagraphNode()]));
    },
    { discrete: true, tag: 'external' },
  );
}

/**
 * Lexical's text import trims a space that touches an element it does not know
 * as inline, so "See @line ok" came back as "Seelineok". The stored markup has
 * no `white-space: pre-wrap` any more, because the server drops it.
 *
 * The display value makes Lexical treat the element as part of the line. Media
 * get a text child as well, because Lexical looks through an inline element
 * without text. Both exist only in the parsed copy: the node importers read
 * neither and drop the child.
 */
function markInlineForImport(dom: Document) {
  dom.body
    .querySelectorAll<HTMLElement>(
      'button[data-mention-id], img, iframe, video',
    )
    .forEach((element) => {
      element.style.display = 'inline-block';
      if (element.tagName !== 'BUTTON') {
        element.textContent = '\uFFFC';
      }
    });
}

function groupTopLevelNodes(nodes: ReturnType<typeof $generateNodesFromDOM>) {
  const blocks = [];
  let paragraph = null;
  for (const node of nodes) {
    if ($isElementNode(node) && !node.isInline()) {
      paragraph = null;
      blocks.push(node);
      continue;
    }
    if (!paragraph) {
      paragraph = $createParagraphNode();
      blocks.push(paragraph);
    }
    paragraph.append(node);
  }
  return blocks;
}
