import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Store } from '@ngrx/store';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { take } from 'rxjs/operators';
import { PageTitleService } from '../../../services/core/page-title.service';
import {
  SuggestionLine,
  SuggestionTopoImage,
  SuggestionsService,
} from '../../../services/crud/suggestions.service';
import { TopoImage } from '../../../models/topo-image';
import { LinePath } from '../../../models/line-path';
import { TopoImageViewerComponent } from '../../shared/components/topo-image/topo-image-viewer.component';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { LoadingState } from '../../../enums/loading-state';
import { ListSkeletonComponent } from '../../shared/components/list-skeleton/list-skeleton.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

type ReviewAction = 'publish' | 'reject';

type ReviewTarget =
  | { kind: 'line'; item: SuggestionLine; action: ReviewAction | null }
  | {
      kind: 'topoImage';
      item: SuggestionTopoImage;
      action: ReviewAction | null;
    };

interface SuggestionLineView extends SuggestionLine {
  preview: TopoImage | null;
}

interface SuggestionTopoImageView extends SuggestionTopoImage {
  preview: TopoImage;
}

@Component({
  providers: [provideIcons({ lucideInfo })],
  selector: 'lc-suggestion-list',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    FormsModule,
    RouterLink,
    TopoImageViewerComponent,
    TopoHierarchyBreadcrumbsComponent,
    ListSkeletonComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmTextarea,
    ...HlmDialogImports,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './suggestion-list.component.html',
  styleUrl: './suggestion-list.component.scss',
})
export class SuggestionListComponent implements OnInit {
  lines = signal<SuggestionLineView[]>([]);
  topoImages = signal<SuggestionTopoImageView[]>([]);
  loading = signal(LoadingState.INITIAL_LOADING);
  loadingStates = LoadingState;
  /** The queue could not be loaded, so there is nothing to show. */
  loadFailed = signal(false);
  dialogVisible = signal(false);
  /** Banana-box target for the review message. */
  message = '';
  saving = signal(false);
  reviewActionChosen = signal(false);
  private pending: ReviewTarget | null = null;
  /** The deep link opens its review dialog on the first load only. */
  private deepLinkHandled = false;

  private cdr = inject(ChangeDetectorRef);
  private suggestionsService = inject(SuggestionsService);
  private route = inject(ActivatedRoute);
  private title = inject(Title);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  ngOnInit() {
    const pageTitle = this.translocoService.translate(
      marker('suggestions.title'),
    );
    this.pageTitleService.setTitle(pageTitle, { heroDefaultBg: true });
    this.store
      .select(selectInstanceName)
      .pipe(take(1))
      .subscribe((instanceName) => {
        this.title.setTitle(`${pageTitle} - ${instanceName}`);
      });
    this.load();
  }

  load() {
    this.loading.set(LoadingState.LOADING);
    this.loadFailed.set(false);
    this.suggestionsService.getQueue().subscribe({
      next: (queue) => {
        this.lines.set(
          queue.lines.map((line) => ({
            ...line,
            preview: this.linePreview(line),
          })),
        );
        this.topoImages.set(
          queue.topoImages.map((image) => {
            const preview = TopoImage.deserialize(image);
            preview.linePaths = [];
            preview.tabuAreas = [];
            return { ...image, preview };
          }),
        );
        this.loading.set(LoadingState.DEFAULT);
        this.openFromQuery();
      },
      error: () => {
        this.lines.set([]);
        this.topoImages.set([]);
        this.loading.set(LoadingState.DEFAULT);
        this.loadFailed.set(true);
      },
    });
  }

  private openFromQuery() {
    if (this.deepLinkHandled) {
      return;
    }
    this.deepLinkHandled = true;
    const lineSlug = this.route.snapshot.queryParamMap.get('line');
    const imageId = this.route.snapshot.queryParamMap.get('topoImage');
    if (lineSlug) {
      const line = this.lines().find((item) => item.slug === lineSlug);
      if (line) {
        this.openReview({ kind: 'line', item: line, action: null });
        this.cdr.markForCheck();
        this.scrollToSuggestion(`suggestion-line-${line.slug}`);
      }
      return;
    }
    if (imageId) {
      const image = this.topoImages().find((item) => item.id === imageId);
      if (image) {
        this.openReview({ kind: 'topoImage', item: image, action: null });
        this.cdr.markForCheck();
        this.scrollToSuggestion(`suggestion-image-${image.id}`);
      }
    }
  }

  private scrollToSuggestion(elementId: string) {
    setTimeout(() => {
      document.getElementById(elementId)?.scrollIntoView({ block: 'center' });
    });
  }

  private linePreview(line: SuggestionLine): TopoImage | null {
    const firstPath = line.linePaths?.[0] as
      { topoImage?: unknown } | undefined;
    if (!firstPath?.topoImage) {
      return null;
    }
    const linePath = LinePath.deserialize(firstPath);
    const topoImage = TopoImage.deserialize(firstPath.topoImage);
    topoImage.linePaths = [linePath];
    return topoImage;
  }

  authorName(author: { firstname: string; lastname: string } | null): string {
    if (!author) {
      return '';
    }
    return `${author.firstname} ${author.lastname}`.trim();
  }

  openReview(target: ReviewTarget) {
    this.pending = target;
    this.reviewActionChosen.set(target.action != null);
    this.message = '';
    this.dialogVisible.set(true);
  }

  confirm(action?: ReviewAction) {
    if (!this.pending || this.saving()) {
      return;
    }
    if (action) {
      this.pending = { ...this.pending, action };
      this.reviewActionChosen.set(true);
    }
    const pending = this.pending;
    if (!pending.action) {
      return;
    }
    const message = this.message.trim() || null;
    const request =
      pending.kind === 'line'
        ? pending.action === 'publish'
          ? this.suggestionsService.publishLine(pending.item.slug, message)
          : this.suggestionsService.rejectLine(pending.item.slug, message)
        : pending.action === 'publish'
          ? this.suggestionsService.publishTopoImage(pending.item.id, message)
          : this.suggestionsService.rejectTopoImage(pending.item.id, message);
    this.saving.set(true);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogVisible.set(false);
        this.pending = null;
        this.reviewActionChosen.set(false);
        this.load();
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }
}
