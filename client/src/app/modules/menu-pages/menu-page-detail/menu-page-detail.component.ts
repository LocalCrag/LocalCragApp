import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { select, Store } from '@ngrx/store';
import { take } from 'rxjs/operators';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-menu-page-detail',
  imports: [HlmSkeleton, SanitizeHtmlPipe, LoadErrorComponent],
  templateUrl: './menu-page-detail.component.html',
  styleUrl: './menu-page-detail.component.scss',
})
export class MenuPageDetailComponent implements OnInit {
  public menuPage = signal<MenuPage | undefined>(undefined);
  public loadingState = LoadingState.LOADING;
  /** The page could not be loaded. */
  public readonly loadFailed = signal(false);

  private destroyRef = inject(DestroyRef);
  private menuPagesService = inject(MenuPagesService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private pageTitleService = inject(PageTitleService);
  private title = inject(Title);
  private store = inject(Store);

  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadMenuPage());
  }

  /** Loads the page. Also called to try again after a failed load. */
  loadMenuPage(): void {
    const menuPageSlug = this.route.snapshot.paramMap.get('menu-page-slug');
    this.loadFailed.set(false);
    this.menuPagesService.getMenuPage(menuPageSlug).subscribe({
      next: (menuPage) => {
        this.menuPage.set(menuPage);
        this.pageTitleService.setTitle(menuPage.title);
        this.store
          .pipe(select(selectInstanceName), take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(`${menuPage.title} - ${instanceName}`);
          });
        this.loadingState = LoadingState.DEFAULT;
      },
      error: (e) => {
        if (e?.status === 404) {
          this.router.navigate(['not-found']);
          return;
        }
        // A server or network error says nothing about whether the page
        // exists.
        this.menuPage.set(undefined);
        this.loadFailed.set(true);
      },
    });
  }
}
