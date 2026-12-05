import { Routes } from '@angular/router';
import { LineComponent } from '../../../line/line/line.component';
import { LineInfoComponent } from '../../../line/line-info/line-info.component';
import { LineAscentsComponent } from '../../../line/line-ascents/line-ascents.component';
import { LineVideosComponent } from '../../../line/line-videos/line-videos.component';
import { canContributeTopo } from '../../../../guards/can-contribute-topo';
import { isLoggedIn } from '../../../../guards/is-logged-in';
import { outdoorMode } from '../../../../guards/outdoor-mode';
import { isModerator } from '../../../../guards/is-moderator';
import { ObjectType } from '../../../../models/object';
import {
  lazyOutletRoute,
  loadCommentsComponent,
  loadGalleryComponent,
  moderatorTaskFormRoutes,
  outletRoute,
} from '../route-helpers';

const linePrefix = 'topo/:crag-slug/:sector-slug/:area-slug/:line-slug';

export const topoLineRoutes: Routes = [
  {
    path: linePrefix,
    component: LineComponent,
    data: { pageTitleHero: true },
    children: [
      {
        path: '',
        pathMatch: 'full',
        component: LineInfoComponent,
        outlet: 'lineContent',
      },
      lazyOutletRoute(
        'statistics',
        () =>
          import('../../../statistics/topo-statistics/topo-statistics.component').then(
            (m) => m.TopoStatisticsComponent,
          ),
        'lineContent',
        { data: { objectType: ObjectType.Line } },
      ),
      outletRoute('ascents', LineAscentsComponent, 'lineContent'),
      outletRoute('videos', LineVideosComponent, 'lineContent'),
      lazyOutletRoute('gallery', loadGalleryComponent, 'lineContent', {
        data: { objectType: ObjectType.Line },
      }),
      lazyOutletRoute('comments', loadCommentsComponent, 'lineContent', {
        data: { objectType: ObjectType.Line },
      }),
      lazyOutletRoute(
        'moderator-tasks',
        () =>
          import('../../../moderator-task/moderator-task-list/moderator-task-list.component').then(
            (m) => m.ModeratorTaskListComponent,
          ),
        'lineContent',
        {
          canActivate: [isModerator],
          data: { scopeType: ObjectType.Line },
        },
      ),
    ],
  },
  ...moderatorTaskFormRoutes(linePrefix, ObjectType.Line),
  {
    path: `${linePrefix}/suggest`,
    loadComponent: () =>
      import('../../../line/line-form/line-form.component').then(
        (m) => m.LineFormComponent,
      ),
    canActivate: [isLoggedIn, outdoorMode],
    data: { suggestProjectClimbed: true },
  },
  {
    path: `${linePrefix}/edit`,
    loadComponent: () =>
      import('../../../line/line-form/line-form.component').then(
        (m) => m.LineFormComponent,
      ),
    canActivate: [canContributeTopo],
  },
  {
    path: 'topo/:crag-slug/:sector-slug/:area-slug/topo-images/:topo-image-id/edit-line-paths',
    loadComponent: () =>
      import('../../../line-path-editor/line-path-form-wrapper/line-path-form-wrapper.component').then(
        (m) => m.LinePathFormWrapperComponent,
      ),
    canActivate: [canContributeTopo],
  },
];
