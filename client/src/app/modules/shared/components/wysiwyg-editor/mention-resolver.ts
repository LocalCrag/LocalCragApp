import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Observable, of } from 'rxjs';
import { catchError, distinctUntilChanged, map } from 'rxjs/operators';
import { selectCurrentUser } from '../../../../ngrx/selectors/auth.selectors';
import { Searchable } from '../../../../models/searchable';
import { ApiService } from '../../../../services/core/api.service';
import {
  isMentionId,
  isMentionType,
  mentionDestination,
  mentionKey,
  mentionPathFromSearchable,
  type MentionRef,
} from './wysiwyg-mention';

/**
 * Looks up a mention when its button is clicked, then opens the current path.
 * The response is a search hit. The address is built with the same router
 * links search uses. A failed lookup opens the not-found page.
 * The result is remembered so a second click on the same mention does not
 * call the API again. What a mention resolves to depends on who is asking
 * (secret spots, for example), so the memory is dropped when the logged-in
 * user changes.
 */
@Injectable({
  providedIn: 'root',
})
export class MentionResolver {
  private http = inject(HttpClient);
  private api = inject(ApiService);
  private router = inject(Router);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);

  private started = false;
  private cache = new Map<string, string | null>();
  private inflight = new Set<string>();
  /** Counts user changes, so an answer for the previous user is not stored. */
  private userGeneration = 0;

  start(): void {
    if (this.started || typeof document === 'undefined') {
      return;
    }
    this.started = true;
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('auxclick', this.onClick, true);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('click', this.onClick, true);
      document.removeEventListener('auxclick', this.onClick, true);
    });
    this.store
      .select(selectCurrentUser)
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.userGeneration++;
        this.cache.clear();
      });
  }

  private load(mention: MentionRef): Observable<string | null> {
    const key = mentionKey(mention.type, mention.id);
    const generation = this.userGeneration;
    const remember = (path: string | null) => {
      if (generation === this.userGeneration) {
        this.cache.set(key, path);
      }
    };
    return this.http
      .get<unknown>(this.api.mentions.get(mention.type, mention.id))
      .pipe(
        map((body) => {
          const path = mentionPathFromSearchable(Searchable.deserialize(body));
          remember(path);
          return path;
        }),
        catchError((error: unknown) => {
          if (error instanceof HttpErrorResponse && error.status === 404) {
            remember(null);
          }
          return of(null);
        }),
      );
  }

  private readonly onClick = (event: MouseEvent): void => {
    const primary = event.type === 'click' && event.button === 0;
    const middle = event.type === 'auxclick' && event.button === 1;
    if (!primary && !middle) {
      return;
    }
    const target = event.target;
    const origin =
      target instanceof Element
        ? target
        : target instanceof Node
          ? target.parentElement
          : null;
    if (!origin) {
      return;
    }
    const control = origin.closest('button[data-mention-id]');
    if (!(control instanceof HTMLButtonElement)) {
      return;
    }
    if (control.closest('lc-wysiwyg-editor')) {
      return;
    }
    const type = (control.getAttribute('data-mention-type') ?? '')
      .trim()
      .toLowerCase();
    const id = (control.getAttribute('data-mention-id') ?? '').trim();
    if (!isMentionType(type) || !isMentionId(id)) {
      return;
    }
    event.preventDefault();
    const newTab = middle || event.metaKey || event.ctrlKey || event.shiftKey;
    const key = mentionKey(type, id);
    if (this.cache.has(key)) {
      this.follow(mentionDestination(this.cache.get(key)), newTab);
      return;
    }
    if (this.inflight.has(key)) {
      return;
    }
    const popup = newTab ? window.open('', '_blank') : null;
    this.inflight.add(key);
    this.load({ type, id }).subscribe((path) => {
      this.inflight.delete(key);
      this.follow(mentionDestination(path), newTab, popup);
    });
  };

  private follow(path: string, newTab: boolean, popup?: Window | null): void {
    const tab =
      popup === undefined && newTab ? window.open('', '_blank') : popup;
    if (tab) {
      tab.opener = null;
      tab.location.href = path;
      return;
    }
    void this.router.navigateByUrl(path);
  }
}
