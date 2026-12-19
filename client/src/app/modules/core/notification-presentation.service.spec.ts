import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { NotificationItem } from '../../models/notification-item';
import { DatePipe } from '../shared/pipes/date.pipe';
import { LineGradePipe } from '../shared/pipes/line-grade.pipe';
import { LanguageService } from '../../services/core/language.service';
import { NotificationPresentationService } from './notification-presentation.service';

describe('NotificationPresentationService topo points weekly', () => {
  let service: NotificationPresentationService;
  let translate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    translate = vi.fn(
      (key: string, params?: { week?: string; summary?: string }) =>
        params?.summary
          ? `${key}|${params.week}|${params.summary}`
          : `${key}|${params?.week ?? ''}`,
    );
    TestBed.configureTestingModule({
      providers: [
        NotificationPresentationService,
        DatePipe,
        { provide: LineGradePipe, useValue: { transform: () => '' } },
        { provide: TranslocoService, useValue: { translate } },
        { provide: LanguageService, useValue: { calculatedLanguage: 'de' } },
      ],
    });
    service = TestBed.inject(NotificationPresentationService);
  });

  function weekly(
    rows: { name: string; points: number }[],
    week = '2026-11-23',
  ): NotificationItem {
    return {
      id: '1',
      type: 'topo_points_weekly',
      timeCreated: '2026-11-30T08:00:00Z',
      actorId: null,
      actorName: null,
      entityType: null,
      entityId: null,
      actionLink: '/topo-quality/trends',
      isDismissed: false,
      properties: { topoPointsWeek: { week, rows } },
    };
  }

  it('formats the week with the app date format and passes the summary', () => {
    const text = service.notificationText(
      weekly([
        { name: 'Ada', points: 4 },
        { name: 'Bea', points: 2 },
      ]),
    );

    expect(text).toBe(
      'menu.notificationTextTopoPointsWeekly|23.11.2026|Ada 4, Bea 2',
    );
  });

  it('uses the empty text when the week has no rows', () => {
    const text = service.notificationText(weekly([]));

    expect(text).toBe('menu.notificationTextTopoPointsWeeklyEmpty|23.11.2026');
  });

  it('keeps an unparseable week string', () => {
    const text = service.notificationText(weekly([], 'not-a-date'));

    expect(text).toBe('menu.notificationTextTopoPointsWeeklyEmpty|not-a-date');
  });
});

describe('NotificationPresentationService comment created', () => {
  it('names the author and what they commented on', () => {
    const translate = vi.fn(
      (key: string, params?: { actor?: string; label?: string }) =>
        `${key}|${params?.actor}|${params?.label}`,
    );
    TestBed.configureTestingModule({
      providers: [
        NotificationPresentationService,
        DatePipe,
        { provide: LineGradePipe, useValue: { transform: () => '' } },
        { provide: TranslocoService, useValue: { translate } },
        { provide: LanguageService, useValue: { calculatedLanguage: 'en' } },
      ],
    });
    const service = TestBed.inject(NotificationPresentationService);

    const text = service.notificationText({
      id: '1',
      type: 'comment_created',
      timeCreated: '2026-12-19T08:00:00Z',
      actorId: 'a',
      actorName: 'Ada Lovelace',
      entityType: 'comment',
      entityId: 'c',
      actionLink: '/news/post?comment=c',
      isDismissed: false,
      properties: { subject: { line: null, topicName: 'Spring opening' } },
    });

    expect(text).toBe(
      'menu.notificationTextCommentCreated|Ada Lovelace|"Spring opening"',
    );
  });
});
