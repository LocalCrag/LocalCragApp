import { LineType } from '../enums/line-type';
import { UserStatisticsModel } from './user-statistics';

describe('UserStatisticsModel', () => {
  it('fills every section with zeros for an empty payload', () => {
    expect(UserStatisticsModel.deserialize({})).toEqual({
      ascentsPerYear: {},
      sessions: [],
      ascentTotals: {
        total: 0,
        flashCount: 0,
        flashPercent: 0,
        faCount: 0,
        upgradeCount: 0,
        downgradeCount: 0,
        biggestUpgradeGrades: 0,
        biggestDowngradeGrades: 0,
        hardestAscentGrades: [],
        hardestFlashGrades: [],
        hardestFaGrades: [],
        softPercent: 0,
        hardPercent: 0,
      },
      globalRankByLineType: {},
      globalRankTop50ByLineType: {},
      globalRankTotalCountByLineType: {},
      globalRanks: [],
      social: { commentsCount: 0, reactionsCount: 0, galleryImagesUploaded: 0 },
      moderation: {
        cragsCreated: 0,
        sectorsCreated: 0,
        areasCreated: 0,
        linesCreated: 0,
        postsWritten: 0,
      },
    });
  });

  it('keeps provided values', () => {
    const hardest = [
      { lineType: LineType.BOULDER, gradeScale: 'FB', gradeValue: 18 },
    ];
    const stats = UserStatisticsModel.deserialize({
      ascentsPerYear: { 2025: 3 },
      sessions: [
        {
          date: '2025-05-01',
          lineType: LineType.BOULDER,
          gradeScale: 'FB',
          grades: [18, 16],
        },
      ],
      ascentTotals: {
        total: 3,
        flashCount: 1,
        flashPercent: 33,
        hardestAscentGrades: hardest,
      },
      globalRankByLineType: { BOULDER: 2 },
      globalRanks: [
        {
          lineType: LineType.BOULDER,
          gradeScale: 'FB',
          rankTop10: 1,
          rankTop50: 2,
          rankTotalCount: 3,
        },
      ],
      social: { commentsCount: 4 },
      moderation: { linesCreated: 9 },
    });
    expect(stats.ascentsPerYear).toEqual({ 2025: 3 });
    expect(stats.sessions[0].grades).toEqual([18, 16]);
    expect(stats.ascentTotals.total).toBe(3);
    expect(stats.ascentTotals.flashPercent).toBe(33);
    expect(stats.ascentTotals.hardestAscentGrades).toEqual(hardest);
    expect(stats.ascentTotals.faCount).toBe(0);
    expect(stats.globalRankByLineType).toEqual({ BOULDER: 2 });
    expect(stats.globalRanks[0].rankTop50).toBe(2);
    expect(stats.social.commentsCount).toBe(4);
    expect(stats.moderation.linesCreated).toBe(9);
    expect(stats.moderation.postsWritten).toBe(0);
  });
});
