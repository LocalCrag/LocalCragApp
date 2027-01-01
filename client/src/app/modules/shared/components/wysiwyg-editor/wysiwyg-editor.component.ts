import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  forwardRef,
  HostListener,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewChild,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ControlValueAccessor,
  FormControl,
  FormGroup,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { $insertGeneratedNodes } from '@lexical/clipboard';
import { $generateNodesFromDOM } from '@lexical/html';
import {
  $createLinkNode,
  $isLinkNode,
  $toggleLink,
  TOGGLE_LINK_COMMAND,
} from '@lexical/link';
import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list';
import {
  $getSelectionStyleValueForProperty,
  $patchStyleText,
} from '@lexical/selection';
import { $findMatchingParent } from '@lexical/utils';
import { CdkContextMenuTrigger } from '@angular/cdk/menu';
import { openContextMenuAt } from '../../../../utility/menu/open-context-menu';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { Store } from '@ngrx/store';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmContextMenuTrigger } from '@spartan-ng/helm/context-menu';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import {
  HlmDropdownMenu,
  HlmDropdownMenuItem,
  HlmDropdownMenuTrigger,
} from '@spartan-ng/helm/dropdown-menu';
import { HlmIgnorePasswordManagers, HlmInput } from '@spartan-ng/helm/input';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { sharedLucideIcons } from '../../utils/prime-icon';
import { FormDirective } from '../../forms/form.directive';
import { ControlGroupDirective } from '../../forms/control-group.directive';
import { FormControlDirective } from '../../forms/form-control.directive';
import { IfErrorDirective } from '../../forms/if-error.directive';
import {
  $createNodeSelection,
  $createTextNode,
  $getNearestNodeFromDOMNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  type ElementFormatType,
  type LexicalCommand,
  type LexicalEditor,
  type LexicalNode,
  type TextNode,
} from 'lexical';
import { catchError, debounceTime, map, switchMap, take } from 'rxjs/operators';
import { forkJoin, of, Subject } from 'rxjs';
import { SearchService } from '../../../../services/crud/search.service';
import { ScalesService } from '../../../../services/crud/scales.service';
import { TranslateSpecialGradesService } from '../../../../services/core/translate-special-grades.service';
import { withAssumedGradeRange } from '../../../../utility/grade/assumed-grade-label';
import { Line } from '../../../../models/line';
import { Searchable } from '../../../../models/searchable';
import {
  lineMentionLabel,
  mentionQueryAt,
  mentionTargetFromSearchable,
  type MentionTarget,
  type MentionType,
} from './wysiwyg-mention';
import { $createWysiwygMentionNode } from './wysiwyg-mention.node';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { UploadService } from '../../../../services/crud/upload.service';
import { providerForUrl } from '../../../../utility/video-source';
import { externalVideoUrlValidator } from '../../../../utility/validators/external-video-url.validator';
import { safeMediaUrl, type WysiwygMediaWidth } from './wysiwyg-html';
import {
  $createWysiwygImageNode,
  $isWysiwygImageNode,
} from './wysiwyg-image.node';
import {
  createWysiwygEditor,
  readWysiwygHtml,
  registerWysiwygEditor,
  writeWysiwygHtml,
} from './wysiwyg-editor.session';
import { sanitizePastedHtml } from './wysiwyg-paste';
import { videoNodeForUrl } from './wysiwyg-video-url';
import { $isWysiwygVideoNode } from './wysiwyg-video.node';
import { LoadingButtonComponent } from '../loading-button/loading-button.component';

export type WysiwygToolbar = 'basic' | 'rich' | 'rich-no-video' | 'mentions';

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface MediaChrome {
  top: number;
  right: number;
  bottom: number;
  left: number;
  image: boolean;
  resizable: boolean;
}

@Component({
  selector: 'lc-wysiwyg-editor',
  templateUrl: './wysiwyg-editor.component.html',
  styleUrl: './wysiwyg-editor.component.scss',
  host: { class: 'lc-wysiwyg-editor' },
  imports: [
    LoadingButtonComponent,
    TranslocoPipe,
    ReactiveFormsModule,
    NgIcon,
    HlmButton,
    HlmInput,
    HlmIgnorePasswordManagers,
    HlmTooltip,
    HlmContextMenuTrigger,
    HlmDropdownMenu,
    HlmDropdownMenuItem,
    HlmDropdownMenuTrigger,
    ...HlmDialogImports,
    ...HlmToggleGroupImports,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => WysiwygEditorComponent),
      multi: true,
    },
    provideIcons(sharedLucideIcons),
  ],
})
export class WysiwygEditorComponent
  implements ControlValueAccessor, OnInit, AfterViewInit, OnChanges, OnDestroy
{
  @Input() placeholder = '';
  @Input() height = '200px';
  @Input() readonly = false;
  @Input() toolbar: WysiwygToolbar = 'rich';

  @ViewChild('editorRoot') editorRoot: ElementRef<HTMLDivElement>;
  @ViewChild('surface') surface: ElementRef<HTMLDivElement>;
  @ViewChild(FormDirective) dialogForm: FormDirective;
  @ViewChild('mediaMenuHost', { read: CdkContextMenuTrigger })
  mediaMenu?: CdkContextMenuTrigger;

  readonly linkForm = new FormGroup({
    url: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, wysiwygLinkValidator],
    }),
  });
  readonly videoForm = new FormGroup({
    url: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, externalVideoUrlValidator()],
    }),
  });
  readonly sizeForm = new FormGroup({
    mode: new FormControl<'full' | 'px'>('full', { nonNullable: true }),
    width: new FormControl<number | string | null>(null, {
      validators: [wysiwygPixelWidthValidator],
    }),
  });

  editorId: string | null = null;
  readonly editable = signal(true);
  readonly showPlaceholder = signal(true);
  readonly uploading = signal(false);
  readonly videoUploadsEnabled = signal(false);
  panel: 'link' | 'video' | 'size' | null = null;
  videoSource: 'link' | 'upload' | null = null;
  readonly bold = signal(false);
  readonly italic = signal(false);
  readonly underline = signal(false);
  readonly linkActive = signal(false);
  canRemoveLink = false;
  readonly color = signal('');
  readonly chrome = signal<MediaChrome | null>(null);
  readonly mentionOpen = signal(false);
  readonly mentionQuery = signal('');
  readonly mentionLoading = signal(false);
  readonly mentionSuggestions = signal<MentionTarget[]>([]);
  readonly mentionIndex = signal(0);
  readonly mentionTop = signal(0);
  readonly mentionLeft = signal(0);
  readonly resizeCorners: ResizeCorner[] = ['nw', 'ne', 'sw', 'se'];

  private editor: LexicalEditor;
  private mounted = false;
  private disabled = false;
  private lastHtml = '';
  /**
   * The editor's own serialization of its content. A value written from outside
   * never equals it (the server drops `white-space: pre-wrap` and the editor
   * classes), so changes are detected against this and not against `lastHtml`.
   */
  private editorHtml = '';
  private queuedHtml: string | null = null;
  private selectedMediaKey: string | null = null;
  private sizeTargetKey: string | null = null;
  private unregister: () => void = () => {};
  private resizeDrag: {
    startX: number;
    startY: number;
    startWidth: number;
    width: number;
    corner: ResizeCorner;
  } | null = null;
  private positionFrame = 0;

  private host = inject(ElementRef<HTMLElement>);
  private uploadService = inject(UploadService);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private searchService = inject(SearchService);
  private scalesService = inject(ScalesService);
  private translateSpecialGrades = inject(TranslateSpecialGradesService);
  private mentionQueries = new Subject<string>();
  private mentionTriggerKey = '';
  private dismissedMention = '';

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  private onPointerMove = (event: PointerEvent) => this.resizeMove(event);
  private onPointerUp = () => this.resizeEnd();

  ngOnInit() {
    const host = this.host.nativeElement;
    this.editorId = host.id || null;
    if (this.editorId) {
      host.removeAttribute('id');
    }
    this.sizeForm.controls.mode.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sizeForm.controls.width.updateValueAndValidity());
    this.store
      .select(selectInstanceSettingsState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((settings) => {
        this.videoUploadsEnabled.set(settings.videoUploadsEnabled === true);
      });
    this.mentionQueries
      .pipe(
        debounceTime(200),
        switchMap((query) => {
          const trimmed = query.trim();
          if (!trimmed) {
            this.mentionLoading.set(false);
            return of([] as MentionTarget[]);
          }
          this.mentionLoading.set(true);
          return this.searchService.search(trimmed).pipe(
            switchMap((results) => this.mentionTargets(results)),
            catchError(() => of([] as MentionTarget[])),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((suggestions) => {
        this.mentionLoading.set(false);
        this.mentionSuggestions.set(suggestions);
        this.mentionIndex.set(0);
      });
  }

  ngAfterViewInit() {
    this.editor = createWysiwygEditor();
    this.unregister = registerWysiwygEditor(this.editor);
    this.unregister = chain(
      this.unregister,
      this.editor.registerCommand(
        PASTE_COMMAND,
        (event) => this.onPaste(event),
        COMMAND_PRIORITY_HIGH,
      ),
    );
    this.unregister = chain(
      this.unregister,
      this.editor.registerCommand(
        KEY_DOWN_COMMAND,
        (event) => this.onMentionKeydown(event),
        COMMAND_PRIORITY_HIGH,
      ),
    );
    if (!this.formatting) {
      const blockCommand = <Payload>(command: LexicalCommand<Payload>) => {
        this.unregister = chain(
          this.unregister,
          this.editor.registerCommand(
            command,
            () => true,
            COMMAND_PRIORITY_CRITICAL,
          ),
        );
      };
      blockCommand(FORMAT_TEXT_COMMAND);
      blockCommand(FORMAT_ELEMENT_COMMAND);
      blockCommand(INSERT_ORDERED_LIST_COMMAND);
      blockCommand(INSERT_UNORDERED_LIST_COMMAND);
      blockCommand(TOGGLE_LINK_COMMAND);
    }
    this.editor.setRootElement(this.editorRoot.nativeElement);
    this.mounted = true;
    this.syncEditable();
    writeWysiwygHtml(this.editor, this.queuedHtml ?? this.lastHtml);
    this.editorHtml = readWysiwygHtml(this.editor);
    const removeUpdateListener = this.editor.registerUpdateListener(
      ({ tags }) => {
        this.refreshChrome();
        if (tags.has('external')) {
          return;
        }
        const html = readWysiwygHtml(this.editor);
        if (html !== this.editorHtml) {
          this.editorHtml = html;
          this.lastHtml = html;
          this.onChange(html);
        }
      },
    );
    this.unregister = chain(this.unregister, () => {
      removeUpdateListener();
      this.editor.setRootElement(null);
    });
    document.addEventListener(
      'selectionchange',
      this.onDocumentSelectionChange,
    );
    this.surface.nativeElement.addEventListener('scroll', this.onSurfaceScroll);
    this.refreshChrome();
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['readonly']) {
      this.syncEditable();
    }
  }

  ngOnDestroy() {
    this.mounted = false;
    cancelAnimationFrame(this.positionFrame);
    this.surface?.nativeElement.removeEventListener(
      'scroll',
      this.onSurfaceScroll,
    );
    document.removeEventListener(
      'selectionchange',
      this.onDocumentSelectionChange,
    );
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerUp);
    this.unregister();
  }

  writeValue(value: string | null): void {
    const next = value ?? '';
    if (next === this.lastHtml && this.mounted) {
      return;
    }
    this.lastHtml = next;
    if (!this.mounted) {
      this.queuedHtml = next;
      return;
    }
    writeWysiwygHtml(this.editor, next);
    this.editorHtml = readWysiwygHtml(this.editor);
    this.refreshChrome();
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
    this.syncEditable();
  }

  get formatting(): boolean {
    return this.toolbar !== 'mentions';
  }

  get lists(): boolean {
    return this.formatting && this.toolbar !== 'basic';
  }

  get images(): boolean {
    return this.formatting && this.toolbar !== 'basic';
  }

  get videos(): boolean {
    return this.toolbar === 'rich';
  }

  focus() {
    this.editor?.focus();
  }

  markTouched() {
    this.onTouched();
  }

  formatText(format: 'bold' | 'italic' | 'underline') {
    this.editor.focus();
    this.editor.dispatchCommand(FORMAT_TEXT_COMMAND, format);
  }

  formatAlign(format: ElementFormatType) {
    this.editor.focus();
    this.editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, format);
  }

  private onPaste(event: Event): boolean {
    if (!(event instanceof ClipboardEvent)) {
      return false;
    }
    const html = event.clipboardData?.getData('text/html');
    if (!html) {
      return false;
    }
    event.preventDefault();
    const sanitized = sanitizePastedHtml(html, {
      lists: this.lists,
      images: this.images,
      videos: this.videos,
      formatting: this.formatting,
    });
    this.editor.update(
      () => {
        const selection = $getSelection();
        if (!selection || !sanitized) {
          return;
        }
        const dom = new DOMParser().parseFromString(sanitized, 'text/html');
        const nodes = $generateNodesFromDOM(this.editor, dom);
        if (nodes.length > 0) {
          $insertGeneratedNodes(this.editor, nodes, selection);
        }
      },
      { tag: PASTE_TAG },
    );
    return true;
  }

  insertList(ordered: boolean) {
    this.editor.focus();
    this.editor.dispatchCommand(
      ordered ? INSERT_ORDERED_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND,
      undefined,
    );
  }

  setColor(color: string | null) {
    this.editor.focus();
    this.editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $patchStyleText(selection, { color });
      }
    });
  }

  togglePanel(panel: 'link' | 'video' | 'size') {
    if (this.panel === panel) {
      this.closePanel(panel);
      return;
    }
    this.panel = panel;
    this.videoSource = null;
    if (panel === 'link') {
      this.canRemoveLink = this.selectionHasLink();
      this.linkForm.reset({ url: this.currentLinkUrl() });
    }
  }

  openVideo(source: 'link' | 'upload') {
    this.videoSource = source;
    if (source === 'link') {
      this.videoForm.reset({ url: '' });
    }
    this.panel = 'video';
  }

  closePanel(panel: 'link' | 'video' | 'size') {
    if (this.panel === panel) {
      this.panel = null;
      this.videoSource = null;
      this.refreshChrome();
    }
  }

  applyLink() {
    if (this.linkForm.invalid) {
      this.dialogForm.markAsTouched();
      return;
    }
    const raw = this.linkForm.controls.url.value;
    const url = linkUrl(raw);
    if (!url) {
      return;
    }
    const label = raw.trim();
    this.editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection) && selection.isCollapsed()) {
        if (!linkFromSelection(selection)) {
          // Inserted text merges into the text at the caret, and `$toggleLink`
          // on a caret links that whole text. Insert the link as its own node.
          const text = $createTextNode(label);
          text.setFormat(selection.format);
          text.setStyle(selection.style);
          selection.insertNodes([$createLinkNode(url).append(text)]);
          return;
        }
        selection.insertText(label);
      }
      $toggleLink(url);
    });
    this.panel = null;
  }

  removeLink() {
    if (!this.canRemoveLink) {
      return;
    }
    this.editor.update(() => {
      $toggleLink(null);
    });
    this.panel = null;
  }

  insertVideo() {
    if (this.videoForm.invalid) {
      this.dialogForm.markAsTouched();
      return;
    }
    const url = this.videoForm.controls.url.value.trim();
    if (!providerForUrl(url)) {
      return;
    }
    this.editor.update(() => {
      const node = videoNodeForUrl(url);
      if (node) {
        insertInline(node);
      }
    });
    this.panel = null;
  }

  openFilePicker(input: HTMLInputElement) {
    input.click();
  }

  onImageSelected(event: Event) {
    this.uploadMedia(event, (uploaded) => {
      const src = safeMediaUrl(uploaded.thumbnailXL || uploaded.path);
      if (!src) {
        return;
      }
      this.editor.update(() => {
        insertInline(
          $createWysiwygImageNode(src, uploaded.originalFilename || ''),
        );
      });
    });
  }

  onVideoSelected(event: Event) {
    this.uploadMedia(event, (uploaded) => {
      const src = safeMediaUrl(uploaded.path);
      if (!src) {
        return;
      }
      this.editor.update(() => {
        const node = videoNodeForUrl(src);
        if (node) {
          insertInline(node);
        }
      });
      // The upload dialog has done its job, like the link dialog after insert.
      this.closePanel('video');
    });
  }

  private readonly onSurfaceScroll = () => this.scheduleChromePosition();

  private readonly onDocumentSelectionChange = () => {
    this.refreshChrome();
    queueMicrotask(() => this.alignSelectionWithDomLink());
  };

  @HostListener('click', ['$event'])
  onSurfaceClick(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const anchor = target.closest('a');
    if (
      anchor &&
      this.editorRoot?.nativeElement.contains(anchor) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey
    ) {
      event.preventDefault();
    }
    const embed = target.closest('[data-wysiwyg-key]');
    if (!(embed instanceof HTMLElement) || !this.editable()) {
      return;
    }
    const key = embed.getAttribute('data-wysiwyg-key');
    if (!key) {
      return;
    }
    this.selectMedia(key);
  }

  private selectMedia(key: string) {
    this.editor.update(() => {
      const node = $getNodeByKey(key);
      if (!$isWysiwygImageNode(node) && !$isWysiwygVideoNode(node)) {
        return;
      }
      const selection = $createNodeSelection();
      selection.add(key);
      $setSelection(selection);
    });
  }

  private mediaWidth(key: string): WysiwygMediaWidth {
    let width: WysiwygMediaWidth = null;
    this.editor.read(() => {
      const node = $getNodeByKey(key);
      if ($isWysiwygImageNode(node) || $isWysiwygVideoNode(node)) {
        width = node.getWidth();
      }
    });
    return width;
  }

  private mediaElement(key: string): HTMLElement | null {
    const media = this.editor
      ?.getElementByKey(key)
      ?.querySelector('img, iframe, video');
    return media instanceof HTMLElement ? media : null;
  }

  onMediaContextMenu(event: MouseEvent) {
    if (!this.editable()) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const embed = target.closest('[data-wysiwyg-key]');
    if (
      !(embed instanceof HTMLElement) ||
      !embed.querySelector('img, iframe, video')
    ) {
      return;
    }
    const key = embed.getAttribute('data-wysiwyg-key');
    if (!key) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.sizeTargetKey = key;
    this.selectMedia(key);
    openContextMenuAt(this.mediaMenu, event);
  }

  openSizeDialog() {
    const key = this.sizeTargetKey;
    if (!key) {
      return;
    }
    const stored = this.mediaWidth(key);
    const rendered = Math.max(
      48,
      Math.round(this.mediaElement(key)?.getBoundingClientRect().width || 48),
    );
    this.sizeForm.reset({
      mode: stored === 'full' ? 'full' : 'px',
      width: typeof stored === 'number' ? stored : rendered,
    });
    this.panel = 'size';
  }

  applySize() {
    this.sizeForm.controls.width.updateValueAndValidity();
    if (this.sizeForm.invalid) {
      this.dialogForm?.markAsTouched();
      return;
    }
    const key = this.sizeTargetKey;
    if (!key) {
      return;
    }
    const width: WysiwygMediaWidth =
      this.sizeForm.controls.mode.value === 'full'
        ? 'full'
        : Math.round(Number(this.sizeForm.controls.width.value));
    this.editor.update(() => {
      const node = $getNodeByKey(key);
      if ($isWysiwygImageNode(node) || $isWysiwygVideoNode(node)) {
        node.setWidth(width);
      }
    });
    this.panel = null;
  }

  deleteSelected() {
    const key = this.selectedMediaKey;
    if (!key) {
      return;
    }
    this.editor.update(() => {
      $getNodeByKey(key)?.remove();
    });
  }

  startResize(event: PointerEvent, corner: ResizeCorner) {
    if (!this.selectedMediaKey) {
      return;
    }
    const media = this.selectedMediaElement();
    if (!media) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const width = media.getBoundingClientRect().width;
    this.resizeDrag = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: width,
      width,
      corner,
    };
    document.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('pointerup', this.onPointerUp);
  }

  private uploadMedia(
    event: Event,
    insert: (file: {
      thumbnailXL?: string;
      path: string;
      originalFilename?: string;
    }) => void,
  ) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    this.uploading.set(true);
    this.uploadService.uploadFile(file).subscribe({
      next: (uploaded) => {
        this.uploading.set(false);
        insert(uploaded);
      },
      error: () => {
        this.uploading.set(false);
      },
    });
  }

  private domLinkPoint(): { node: Node; offset: number } | null {
    const root = this.editorRoot?.nativeElement;
    const selection = document.getSelection();
    const anchor = selection?.anchorNode;
    if (!root || !selection || !anchor || !root.contains(anchor)) {
      return null;
    }
    const element = anchor instanceof Element ? anchor : anchor.parentElement;
    if (!element?.closest('a')) {
      return null;
    }
    return { node: anchor, offset: selection.anchorOffset };
  }

  private alignSelectionWithDomLink() {
    const point = this.domLinkPoint();
    if (!point || !this.editor || !this.mounted || this.panel) {
      return;
    }
    let alreadyInside = false;
    this.editor.read(() => {
      alreadyInside = !!linkFromSelection($getSelection());
    });
    if (alreadyInside) {
      return;
    }
    this.editor.update(() => {
      if (linkFromSelection($getSelection())) {
        return;
      }
      const nearest = $getNearestNodeFromDOMNode(point.node);
      if (!nearest) {
        return;
      }
      if ($isTextNode(nearest)) {
        const offset = Math.min(point.offset, nearest.getTextContentSize());
        nearest.select(offset, offset);
        return;
      }
      const link = $isLinkNode(nearest)
        ? nearest
        : $findMatchingParent(nearest, $isLinkNode);
      if ($isLinkNode(link)) {
        link.select(0, 0);
      }
    });
  }

  private selectionHasLink(): boolean {
    let found = false;
    this.editor.read(() => {
      found = !!linkFromSelection($getSelection());
    });
    return found;
  }

  private currentLinkUrl(): string {
    let url = '';
    this.editor.read(() => {
      url = linkFromSelection($getSelection())?.getURL() ?? '';
    });
    return url;
  }

  private refreshChrome() {
    if (!this.editor) {
      return;
    }
    this.showPlaceholder.set(readWysiwygHtml(this.editor) === '');
    this.editor.read(() => {
      const selection = $getSelection();
      this.bold.set(
        $isRangeSelection(selection) && selection.hasFormat('bold'),
      );
      this.italic.set(
        $isRangeSelection(selection) && selection.hasFormat('italic'),
      );
      this.underline.set(
        $isRangeSelection(selection) && selection.hasFormat('underline'),
      );
      const insideLink =
        !!linkFromSelection(selection) || !!this.domLinkPoint();
      this.linkActive.set(
        insideLink || (this.panel === 'link' && this.linkActive()),
      );
      this.color.set(
        $isRangeSelection(selection)
          ? $getSelectionStyleValueForProperty(selection, 'color', '')
          : '',
      );
      this.selectedMediaKey = null;
      const selected = selection ? selection.getNodes()[0] : null;
      if ($isWysiwygImageNode(selected) || $isWysiwygVideoNode(selected)) {
        this.selectedMediaKey = selected.getKey();
      }
    });
    this.scheduleChromePosition();
    this.syncMentionMenu();
  }

  scheduleChromePosition() {
    cancelAnimationFrame(this.positionFrame);
    this.positionFrame = requestAnimationFrame(() => this.positionChrome());
  }

  private mentionTargets(results: Searchable[]) {
    const entries = results
      .map((item) => ({
        item,
        target: mentionTargetFromSearchable(item),
      }))
      .filter(
        (entry): entry is { item: Searchable; target: MentionTarget } =>
          entry.target !== null,
      );
    if (entries.length === 0) {
      return of([] as MentionTarget[]);
    }
    return forkJoin(
      entries.map(({ item, target }) => {
        if (target.type !== 'line' || !item.line) {
          return of(target);
        }
        return this.lineGradeLabel(item.line).pipe(
          map((grade) => ({
            ...target,
            label: lineMentionLabel(target.label, grade),
          })),
          catchError(() => of(target)),
        );
      }),
    );
  }

  private lineGradeLabel(line: Line) {
    return this.store.select(selectInstanceSettingsState).pipe(
      take(1),
      switchMap((settings) => {
        const value = settings.displayUserGrades
          ? line.userGradeValue
          : line.authorGradeValue;
        return this.scalesService
          .gradeNameByValue(line.type, line.gradeScale, value)
          .pipe(
            switchMap((gradeName) =>
              withAssumedGradeRange(
                this.scalesService,
                line,
                value,
                this.translateSpecialGrades.translate(gradeName ?? ''),
              ),
            ),
          );
      }),
    );
  }

  mentionTypeKey(type: MentionType): string {
    switch (type) {
      case 'line':
        /** t(wysiwygEditor.mentionType.line) */
        return 'wysiwygEditor.mentionType.line';
      case 'area':
        return 'searchDialog.area';
      case 'sector':
        return 'searchDialog.sector';
      case 'crag':
        return 'searchDialog.crag';
      case 'user':
        return 'searchDialog.user';
      case 'rock_explorer_feature':
        return 'searchDialog.rockExplorerFeature';
    }
  }

  insertMention(target: MentionTarget) {
    this.editor.focus();
    this.editor.update(() => {
      const trigger = this.readMentionTrigger();
      if (!trigger) {
        return;
      }
      const text = trigger.node.getTextContent();
      const before = text.slice(0, trigger.start);
      const after = text.slice(trigger.offset);
      const mention = $createWysiwygMentionNode(target);
      const needsSpace = after.length === 0 || !/^\s/.test(after);
      const trailing = $createTextNode(`${needsSpace ? ' ' : ''}${after}`);
      if (before.length === 0) {
        trigger.node.replace(mention);
      } else {
        trigger.node.setTextContent(before);
        trigger.node.insertAfter(mention);
      }
      mention.insertAfter(trailing);
      const caret = needsSpace ? 1 : 0;
      trailing.select(caret, caret);
    });
    this.mentionOpen.set(false);
    this.mentionTriggerKey = '';
  }

  private onMentionKeydown(event: KeyboardEvent): boolean {
    if (!this.mentionOpen()) {
      return false;
    }
    const suggestions = this.mentionSuggestions();
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      this.mentionIndex.update((index) => (index + 1) % suggestions.length);
      return true;
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      this.mentionIndex.update(
        (index) => (index - 1 + suggestions.length) % suggestions.length,
      );
      return true;
    }
    if (
      (event.key === 'Enter' || event.key === 'Tab') &&
      suggestions.length > 0
    ) {
      event.preventDefault();
      this.insertMention(suggestions[this.mentionIndex()] ?? suggestions[0]);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.dismissedMention = this.mentionTriggerKey;
      this.mentionOpen.set(false);
      return true;
    }
    return false;
  }

  private readMentionTrigger(): {
    node: TextNode;
    start: number;
    offset: number;
    query: string;
  } | null {
    const selection = $getSelection();
    if (
      !$isRangeSelection(selection) ||
      !selection.isCollapsed() ||
      selection.anchor.type !== 'text'
    ) {
      return null;
    }
    const node = selection.anchor.getNode();
    if (!$isTextNode(node)) {
      return null;
    }
    const found = mentionQueryAt(
      node.getTextContent(),
      selection.anchor.offset,
    );
    if (!found) {
      return null;
    }
    return {
      node,
      start: found.start,
      offset: selection.anchor.offset,
      query: found.query,
    };
  }

  private syncMentionMenu() {
    if (!this.editor || !this.editable()) {
      this.mentionOpen.set(false);
      return;
    }
    let trigger: { key: string; query: string } | null = null;
    this.editor.read(() => {
      const found = this.readMentionTrigger();
      if (!found) {
        return;
      }
      trigger = {
        key: `${found.node.getKey()}:${found.start}`,
        query: found.query,
      };
    });
    if (!trigger) {
      this.dismissedMention = '';
      this.mentionOpen.set(false);
      this.mentionTriggerKey = '';
      return;
    }
    if (trigger.key === this.dismissedMention) {
      this.mentionOpen.set(false);
      return;
    }
    const queryChanged =
      !this.mentionOpen() || trigger.query !== this.mentionQuery();
    this.mentionTriggerKey = trigger.key;
    this.mentionQuery.set(trigger.query);
    this.mentionOpen.set(true);
    if (queryChanged) {
      this.mentionSuggestions.set([]);
      this.mentionLoading.set(trigger.query.trim().length > 0);
      this.mentionQueries.next(trigger.query);
    }
  }

  private positionMentionMenu() {
    if (!this.mentionOpen()) {
      return;
    }
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0) {
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (rect.top === 0 && rect.bottom === 0) {
      return;
    }
    const menuHeight = 220;
    const below = rect.bottom + 4;
    const top =
      below + menuHeight > window.innerHeight
        ? Math.max(8, rect.top - menuHeight - 4)
        : below;
    this.mentionTop.set(top);
    this.mentionLeft.set(
      Math.max(8, Math.min(rect.left, window.innerWidth - 280)),
    );
  }

  private positionChrome() {
    this.positionMentionMenu();
    const key = this.selectedMediaKey;
    const surface = this.surface?.nativeElement;
    const dom = key ? this.editor?.getElementByKey(key) : null;
    surface
      ?.querySelectorAll('.lc-wysiwyg-embed--selected')
      .forEach((element) =>
        element.classList.remove('lc-wysiwyg-embed--selected'),
      );
    if (!dom || !surface) {
      this.chrome.set(null);
      return;
    }
    dom.classList.add('lc-wysiwyg-embed--selected');
    const media = dom.getBoundingClientRect();
    const box = surface.getBoundingClientRect();
    this.chrome.set({
      top: media.top - box.top + surface.scrollTop,
      right: media.right - box.left + surface.scrollLeft,
      bottom: media.bottom - box.top + surface.scrollTop,
      left: media.left - box.left + surface.scrollLeft,
      image: !!dom.querySelector('img'),
      resizable: !!dom.querySelector('img, iframe, video'),
    });
  }

  private selectedMediaElement(): HTMLElement | null {
    const media = this.selectedMediaKey
      ? this.editor
          ?.getElementByKey(this.selectedMediaKey)
          ?.querySelector('img, iframe, video')
      : null;
    return media instanceof HTMLElement ? media : null;
  }

  private resizeMove(event: PointerEvent) {
    if (!this.resizeDrag || !this.selectedMediaKey) {
      return;
    }
    const dx = event.clientX - this.resizeDrag.startX;
    const dy = event.clientY - this.resizeDrag.startY;
    const alongX = this.resizeDrag.corner.endsWith('e') ? dx : -dx;
    const alongY = this.resizeDrag.corner.startsWith('s') ? dy : -dy;
    const delta = Math.abs(alongX) >= Math.abs(alongY) ? alongX : alongY;
    const width = Math.max(48, Math.round(this.resizeDrag.startWidth + delta));
    this.resizeDrag.width = width;
    const media = this.selectedMediaElement();
    if (media) {
      media.style.width = `${width}px`;
    }
    this.positionChrome();
  }

  private resizeEnd() {
    document.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerup', this.onPointerUp);
    const width = this.resizeDrag?.width;
    const key = this.selectedMediaKey;
    this.resizeDrag = null;
    if (!width || !key) {
      return;
    }
    this.editor.update(() => {
      const node = $getNodeByKey(key);
      if ($isWysiwygImageNode(node) || $isWysiwygVideoNode(node)) {
        node.setWidth(width);
      }
    });
  }

  private syncEditable() {
    const editable = !this.disabled && !this.readonly;
    if (!editable) {
      this.panel = null;
      this.videoSource = null;
    }
    this.editable.set(editable);
    this.editor?.setEditable(editable);
  }
}

function chain(first: () => void, second: () => void): () => void {
  return () => {
    first();
    second();
  };
}

function linkFromSelection(selection: ReturnType<typeof $getSelection>) {
  if (!$isRangeSelection(selection)) {
    return null;
  }
  const candidates: LexicalNode[] = [
    selection.anchor.getNode(),
    selection.focus.getNode(),
  ];
  if (selection.isCollapsed() && selection.anchor.type === 'element') {
    const parent = selection.anchor.getNode();
    if ($isElementNode(parent)) {
      const child = parent.getChildAtIndex(selection.anchor.offset);
      if (child) {
        candidates.push(child);
      }
    }
  }
  candidates.push(...selection.getNodes());
  for (const node of candidates) {
    if ($isLinkNode(node)) {
      return node;
    }
    const parent = $findMatchingParent(node, $isLinkNode);
    if ($isLinkNode(parent)) {
      return parent;
    }
  }
  return null;
}

function linkUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  if (!/^https?:\/\//i.test(withScheme)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const typedHost = withScheme
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '');
  if (typedHost.toLowerCase() !== url.hostname.toLowerCase()) {
    return null;
  }
  return validLinkHost(url.hostname) ? url.href : null;
}

function validLinkHost(host: string): boolean {
  if (host === 'localhost') {
    return true;
  }
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
    return host.split('.').every((part) => Number(part) <= 255);
  }
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(host);
}

function wysiwygPixelWidthValidator(
  control: AbstractControl,
): ValidationErrors | null {
  if (control.parent?.get('mode')?.value !== 'px') {
    return null;
  }
  const raw = control.value;
  if (raw === null || raw === '') {
    return { required: true };
  }
  const width = Number(raw);
  if (!Number.isFinite(width) || width < 48) {
    return { invalidWidth: true };
  }
  return null;
}

function wysiwygLinkValidator(
  control: AbstractControl,
): ValidationErrors | null {
  const value = trimmedControlValue(control);
  if (!value) {
    return { required: true };
  }
  return linkUrl(value) ? null : { invalidUrl: true };
}

function trimmedControlValue(control: AbstractControl): string {
  return typeof control.value === 'string' ? control.value.trim() : '';
}

function insertInline(node: LexicalNode) {
  const selection = $getSelection();
  if ($isRangeSelection(selection)) {
    selection.insertNodes([node]);
    return;
  }
  const root = $getRoot();
  const last = root.getLastChild();
  if ($isElementNode(last)) {
    last.append(node);
    return;
  }
  root.append(node);
}
