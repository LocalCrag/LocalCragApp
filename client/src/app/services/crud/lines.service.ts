import { Injectable, inject } from '@angular/core';
import { ApiService } from '../core/api.service';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Line } from '../../models/line';
import { Video } from '../../models/video';
import { Paginated } from '../../models/paginated';
import {
  ApiQueryParams,
  httpGetOptions,
} from '../../utility/http/query-params';

/**
 * CRUD service for lines.
 */
@Injectable({
  providedIn: 'root',
})
export class LinesService {
  private api = inject(ApiService);
  private http = inject(HttpClient);

  /**
   * Creates a Line.
   *
   * @param line Line to persist.
   * @param areaSlug Slug of the area to create the line in.
   * @return Observable of a Line.
   */
  public createLine(line: Line, areaSlug: string): Observable<Line> {
    return this.http
      .post(this.api.lines.create(areaSlug), Line.serialize(line))
      .pipe(map(Line.deserialize));
  }

  public getLines(params: ApiQueryParams): Observable<Paginated<Line>> {
    return this.http
      .get(this.api.lines.getList(), httpGetOptions(params))
      .pipe(map((payload) => Paginated.deserialize(payload, Line.deserialize)));
  }

  public getLinesForLineEditor(areaSlug: string): Observable<Line[]> {
    return this.http
      .get(this.api.lines.getListForLineEditor(areaSlug))
      .pipe(map((lineListJson: any) => lineListJson.map(Line.deserialize)));
  }

  /**
   * Finds lines by exact name (case-insensitive) across the whole system.
   */
  public findByName(
    name: string,
    excludeId: string | null = null,
  ): Observable<Line[]> {
    const params: Record<string, string> = { name };
    if (excludeId) {
      params['excludeId'] = excludeId;
    }
    return this.http
      .get(this.api.lines.findByName(), { params })
      .pipe(map((payload: any) => payload.map(Line.deserialize)));
  }

  /**
   * Returns a Line.
   *
   * @param slug Slug of the Line to load.
   * @return Observable of a Line.
   */
  public getLine(slug: string): Observable<Line> {
    return this.http
      .get(this.api.lines.getDetail(slug))
      .pipe(map(Line.deserialize));
  }

  /**
   * Deletes a Line.
   *
   * @param line Line to delete.
   * @return Observable of a Line.
   */
  public deleteLine(line: Line): Observable<null> {
    return this.http
      .delete(this.api.lines.delete(line.slug))
      .pipe(map(() => null));
  }

  /**
   * Updates a Line.
   *
   * @param line Line to persist.
   * @return Observable of null.
   */
  public updateLine(line: Line): Observable<Line> {
    return this.http
      .put(this.api.lines.update(line.slug), Line.serialize(line))
      .pipe(map(Line.deserialize));
  }

  /**
   * Appends one line video and returns the line.
   */
  public addLineVideo(lineSlug: string, video: Video): Observable<Line> {
    return this.http
      .post(this.api.lines.addVideo(lineSlug), Video.serialize(video))
      .pipe(map(Line.deserialize));
  }

  /**
   * Replaces one line video and returns the line.
   */
  public updateLineVideo(
    lineSlug: string,
    videoId: string,
    video: Video,
  ): Observable<Line> {
    return this.http
      .put(this.api.lines.video(lineSlug, videoId), Video.serialize(video))
      .pipe(map(Line.deserialize));
  }

  /**
   * Removes one line video and returns the line.
   */
  public deleteLineVideo(lineSlug: string, videoId: string): Observable<Line> {
    return this.http
      .delete(this.api.lines.video(lineSlug, videoId))
      .pipe(map(Line.deserialize));
  }

  /**
   * Moves the line to a new area.
   *
   * @param lineSlug Slug of the line to move.
   * @param targetAreaId ID of the area to move the line to.
   */
  public moveLine(lineSlug: string, targetAreaId: string): Observable<Line> {
    return this.http
      .put(this.api.lines.move(lineSlug), { areaId: targetAreaId })
      .pipe(map(Line.deserialize));
  }
}
