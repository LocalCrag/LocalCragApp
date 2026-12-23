import { Injectable, inject } from '@angular/core';
import { ApiService } from '../core/api.service';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { Searchable } from '../../models/searchable';
import { ObjectType } from '../../models/object';
import { httpGetOptions } from '../../utility/http/query-params';

/** The server cuts longer queries to this length, so the client never sends more. */
export const MAX_SEARCH_QUERY_LENGTH = 64;

@Injectable({
  providedIn: 'root',
})
export class SearchService {
  private api = inject(ApiService);
  private http = inject(HttpClient);

  public search(
    query: string,
    objectType?: ObjectType,
  ): Observable<Searchable[]> {
    return this.http
      .get(
        this.api.search.search(query.slice(0, MAX_SEARCH_QUERY_LENGTH)),
        httpGetOptions(objectType ? { objectType } : undefined),
      )
      .pipe(
        map((searchListJson: any) =>
          searchListJson.map(Searchable.deserialize),
        ),
      );
  }
}
