import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { select, Store } from '@ngrx/store';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { catchError, switchMap, take } from 'rxjs/operators';
import { forkJoin, merge, of, Subject, throwError } from 'rxjs';
import { AscentVideoGroup, Line } from '../../../models/line';
import { User } from '../../../models/user';
import { Video } from '../../../models/video';
import { LinesService } from '../../../services/crud/lines.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import {
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { VideoPlayerComponent } from '../../shared/components/video-player/video-player.component';
import {
  openAscentVideoModerationDialog,
  openAscentVideoRemovalDialog,
} from '../ascent-video-moderation-dialog/ascent-video-moderation-dialog.component';
import { withAssumedGradeRange } from '../../../utility/grade/assumed-grade-label';
import {
  formatVideoStart,
  providerForUrl,
} from '../../../utility/video-source';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import {
  lucideExternalLink,
  lucideInstagram,
  lucideLink,
  lucidePencil,
  lucidePlus,
  lucideTrash2,
  lucideVideo,
  lucideYoutube,
} from '@ng-icons/lucide';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { PageTitleService } from '../../../services/core/page-title.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import {
  openAddLineVideoDialog,
  openEditLineVideoDialog,
} from '../add-line-video-dialog/add-line-video-dialog.component';

interface PlayableVideo {
  key: string;
  kind: 'line' | 'ascent';
  title: string;
  url: string;
  source: string | null;
  fileId: string | null;
  startSeconds: number | null;
  badge: string;
  climberId: string | null;
  climberName: string | null;
  climberLink: string | null;
  ascentId: string | null;
  indexInAscent: number | null;
  videoId: string | null;
}

@Component({
  selector: 'lc-line-videos',
  templateUrl: './line-videos.component.html',
  styleUrl: './line-videos.component.scss',
  providers: [
    provideIcons({
      lucideExternalLink,
      lucideInstagram,
      lucideLink,
      lucidePencil,
      lucidePlus,
      lucideTrash2,
      lucideVideo,
      lucideYoutube,
    }),
  ],
  imports: [
    TranslocoDirective,
    VideoPlayerComponent,
    RouterLink,
    NgIcon,
    LoadErrorComponent,
  ],
})
export class LineVideosComponent implements OnInit {
  readonly line = signal<Line | null>(null);
  /** The line could not be loaded, so there are no videos to show. */
  readonly loadFailed = signal(false);
  readonly canManageLineVideos = signal(false);
  private readonly currentUser = signal<User | null>(null);

  readonly selectedKey = signal<string | null>(null);
  private requestedAscentId: string | null = null;

  private dialogService = inject(HlmDialogService);
  private linesService = inject(LinesService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private scalesService = inject(ScalesService);
  private translateSpecialGradesService = inject(TranslateSpecialGradesService);
  private pageTitleService = inject(PageTitleService);
  private confirmDialog = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);
  private retryRequested = new Subject<void>();

  ngOnInit() {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.requestedAscentId = params.get('ascent');
        this.selectRequestedAscent();
      });

    merge(this.route.parent.parent.paramMap, this.retryRequested)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadFailed.set(false);
        this.line.set(null);
        this.canManageLineVideos.set(false);
        this.currentUser.set(null);
        this.selectedKey.set(null);
        const lineSlug =
          this.route.parent.parent.snapshot.paramMap.get('line-slug');
        forkJoin({
          line: this.linesService.getLine(lineSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return of(null);
              }
              // An ended session (401) is left to the auth flow; any other
              // error is passed on, so it is still reported.
              this.loadFailed.set(true);
              return e.status === 401 ? of(null) : throwError(() => e);
            }),
          ),
          auth: waitForAuthState(this.store),
        }).subscribe(({ line, auth }) => {
          if (!line) {
            return;
          }
          this.line.set(line);
          this.currentUser.set(auth.user);
          this.canManageLineVideos.set(this.mayAddLineVideo(line, auth.user));
          this.selectRequestedAscent();
          this.setPageTitle(line);
        });
      });
  }

  /** Loads the line again after a failed load. */
  retryLoad() {
    this.retryRequested.next();
  }

  private setPageTitle(line: Line) {
    forkJoin([
      this.store.pipe(select(selectInstanceSettingsState), take(1)),
      this.store.select(selectInstanceName).pipe(take(1)),
    ]).subscribe(([instanceSettings, instanceName]) => {
      const gradeValue = instanceSettings.displayUserGrades
        ? line.userGradeValue
        : line.authorGradeValue;
      this.scalesService
        .gradeNameByValue(line.type, line.gradeScale, gradeValue)
        .pipe(
          switchMap((gradeName) =>
            withAssumedGradeRange(
              this.scalesService,
              line,
              gradeValue,
              this.translateSpecialGradesService.translate(gradeName),
            ),
          ),
          take(1),
        )
        .subscribe((displayGrade) => {
          this.title.setTitle(
            `${line.name} ${displayGrade} / ${this.translocoService.translate(marker('line.videos'))} - ${instanceName}`,
          );
        });
    });
  }

  get items(): PlayableVideo[] {
    const line = this.line();
    const lineVideos = (line?.videos ?? []).map((video, index) =>
      this.lineVideo(video, index),
    );
    const ascentVideos = (line?.ascentVideos ?? [])
      .map((group) => this.ascentVideo(group))
      .filter((item): item is PlayableVideo => item !== null);
    return [...lineVideos, ...ascentVideos];
  }

  get selected(): PlayableVideo | null {
    const items = this.items;
    if (!items.length) {
      return null;
    }
    return items.find((item) => item.key === this.selectedKey()) ?? items[0];
  }

  select(item: PlayableVideo) {
    this.selectedKey.set(item.key);
  }

  addVideo() {
    const line = this.line();
    if (!line || !this.canManageLineVideos()) {
      return;
    }
    const ref = openAddLineVideoDialog(
      this.dialogService,
      this.translocoService,
      line.slug,
    );
    ref.closed$.pipe(take(1)).subscribe((updated: Line | undefined) => {
      if (!updated) {
        return;
      }
      this.line.set(updated);
      const videos = updated.videos ?? [];
      const added = videos[videos.length - 1];
      if (added?.id) {
        this.selectedKey.set(`line-${added.id}`);
      }
      this.syncVideosTab(updated);
    });
  }

  private selectRequestedAscent() {
    if (!this.line() || !this.requestedAscentId) {
      return;
    }
    const match = this.items.find(
      (item) => item.ascentId === this.requestedAscentId,
    );
    if (match) {
      this.selectedKey.set(match.key);
    }
  }

  editVideo(item: PlayableVideo) {
    const line = this.line();
    const video = line?.videos?.find((entry) => entry.id === item.videoId);
    if (!line || !video?.id || !this.canManageLineVideos()) {
      return;
    }
    const ref = openEditLineVideoDialog(
      this.dialogService,
      this.translocoService,
      line.slug,
      video,
    );
    ref.closed$.pipe(take(1)).subscribe((updated: Line | undefined) => {
      if (!updated) {
        return;
      }
      this.line.set(updated);
      this.selectedKey.set(`line-${video.id}`);
      this.syncVideosTab(updated);
    });
  }

  deleteVideo(item: PlayableVideo) {
    const line = this.line();
    const videoId = item.videoId;
    if (!line || !videoId || !this.canManageLineVideos()) {
      return;
    }
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('line.line.deleteVideoMessage'),
      ),
      destructive: true,
      accept: () => {
        this.linesService.deleteLineVideo(line.slug, videoId).subscribe({
          next: (updated) => {
            this.line.set(updated);
            if (this.selectedKey() === item.key) {
              this.selectedKey.set(null);
            }
            this.syncVideosTab(updated);
          },
          error: () => this.store.dispatch(toastNotification('UNKNOWN_ERROR')),
        });
      },
    });
  }

  canModerateAscentVideo(video: PlayableVideo): boolean {
    const user = this.currentUser();
    return !!user?.moderator && !!video.ascentId && video.climberId !== user.id;
  }

  openModeration(video: PlayableVideo) {
    if (!this.canModerateAscentVideo(video)) {
      return;
    }
    this.openAscentVideoDialog(video, openAscentVideoModerationDialog);
  }

  deleteAscentVideo(video: PlayableVideo) {
    if (!this.canModerateAscentVideo(video)) {
      return;
    }
    this.openAscentVideoDialog(video, openAscentVideoRemovalDialog);
  }

  private openAscentVideoDialog(
    video: PlayableVideo,
    open: typeof openAscentVideoModerationDialog,
  ) {
    if (!video.ascentId) {
      return;
    }
    const ref = open(this.dialogService, this.translocoService, {
      ascentId: video.ascentId,
      video: this.videoForAscent(video.ascentId),
    });
    ref?.closed$.pipe(take(1)).subscribe((next: Video | null | undefined) => {
      if (next === undefined || !video.ascentId) {
        return;
      }
      const removed = next?.url !== video.url;
      this.replaceAscentVideo(video.ascentId, next);
      if (removed) {
        this.selectedKey.set(null);
      }
      const line = this.line();
      if (line) {
        this.syncVideosTab(line);
      }
    });
  }

  startLabel(seconds: number | null): string | null {
    return formatVideoStart(seconds);
  }

  private resolvedSource(video: Video): string | null {
    if (video.source === 'upload' || video.fileId) {
      return 'upload';
    }
    return providerForUrl(video.url) ?? video.source ?? null;
  }

  sourceIcon(source: string | null): string {
    switch (source) {
      case 'youtube':
        return 'lucideYoutube';
      case 'instagram':
        return 'lucideInstagram';
      case 'upload':
      case 'vimeo':
        return 'lucideVideo';
      default:
        return 'lucideLink';
    }
  }

  private mayAddLineVideo(line: Line, user: User | null): boolean {
    if (!user) {
      return false;
    }
    if (line.publicationStatus === 'draft') {
      return line.createdById === user.id;
    }
    return !!user.moderator;
  }

  private syncVideosTab(line: Line) {
    const count = line.playableVideoCount();
    this.pageTitleService.state$.pipe(take(1)).subscribe((state) => {
      if (!state.tabs) {
        return;
      }
      this.pageTitleService.setTabs(
        state.tabs.map((tab) => {
          const link = String(tab.routerLink ?? '');
          return link.endsWith('/videos')
            ? { ...tab, badge: String(count) }
            : tab;
        }),
      );
    });
  }

  private lineVideo(video: Video, index: number): PlayableVideo {
    return {
      key: video.id ? `line-${video.id}` : `line-${index}-${video.url}`,
      kind: 'line',
      title: video.title,
      url: video.url,
      source: this.resolvedSource(video),
      fileId: video.fileId ?? null,
      startSeconds: video.startSeconds ?? null,
      badge: 'line',
      climberId: null,
      climberName: null,
      climberLink: null,
      ascentId: null,
      indexInAscent: null,
      videoId: video.id,
    };
  }

  private ascentVideo(group: AscentVideoGroup): PlayableVideo | null {
    const video = group.video;
    if (!video) {
      return null;
    }
    const climberName = [group.user?.firstname, group.user?.lastname]
      .filter(Boolean)
      .join(' ');
    return {
      key: `ascent-${group.ascentId}-${video.url}`,
      kind: 'ascent',
      title: video.title,
      url: video.url,
      source: this.resolvedSource(video),
      fileId: null,
      startSeconds: video.startSeconds ?? null,
      badge: 'ascent',
      climberId: group.user?.id ?? null,
      climberName: climberName || null,
      climberLink: group.user?.slug ? `/users/${group.user.slug}` : null,
      ascentId: group.ascentId,
      indexInAscent: null,
      videoId: null,
    };
  }

  private videoForAscent(ascentId: string) {
    const group = (this.line()?.ascentVideos ?? []).find(
      (item) => item.ascentId === ascentId,
    );
    return group?.video ?? null;
  }

  private replaceAscentVideo(ascentId: string, video: Video | null) {
    const line = this.line();
    if (!line) {
      return;
    }
    const ascentVideos = (line.ascentVideos ?? [])
      .map((group) =>
        group.ascentId === ascentId ? { ...group, video } : group,
      )
      .filter((group) => group.video != null);
    this.line.set(
      Object.assign(Object.create(Object.getPrototypeOf(line)), line, {
        ascentVideos,
      }),
    );
  }
}
