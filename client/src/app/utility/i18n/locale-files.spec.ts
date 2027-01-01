import MessageFormat from '@messageformat/core';
import deGymJson from '../../../assets/i18n/de-gym.json';
import deJson from '../../../assets/i18n/de.json';
import enGymJson from '../../../assets/i18n/en-gym.json';
import enJson from '../../../assets/i18n/en.json';
import frGymJson from '../../../assets/i18n/fr-gym.json';
import frJson from '../../../assets/i18n/fr.json';
import itGymJson from '../../../assets/i18n/it-gym.json';
import itJson from '../../../assets/i18n/it.json';
import nlGymJson from '../../../assets/i18n/nl-gym.json';
import nlJson from '../../../assets/i18n/nl.json';
import areaDeGymJson from '../../../assets/i18n/area/de-gym.json';
import areaDeJson from '../../../assets/i18n/area/de.json';
import areaEnGymJson from '../../../assets/i18n/area/en-gym.json';
import areaEnJson from '../../../assets/i18n/area/en.json';
import areaFrGymJson from '../../../assets/i18n/area/fr-gym.json';
import areaFrJson from '../../../assets/i18n/area/fr.json';
import areaItGymJson from '../../../assets/i18n/area/it-gym.json';
import areaItJson from '../../../assets/i18n/area/it.json';
import areaNlGymJson from '../../../assets/i18n/area/nl-gym.json';
import areaNlJson from '../../../assets/i18n/area/nl.json';
import closableFormDeGymJson from '../../../assets/i18n/closableForm/de-gym.json';
import closableFormDeJson from '../../../assets/i18n/closableForm/de.json';
import closableFormEnGymJson from '../../../assets/i18n/closableForm/en-gym.json';
import closableFormEnJson from '../../../assets/i18n/closableForm/en.json';
import closableFormFrGymJson from '../../../assets/i18n/closableForm/fr-gym.json';
import closableFormFrJson from '../../../assets/i18n/closableForm/fr.json';
import closableFormItGymJson from '../../../assets/i18n/closableForm/it-gym.json';
import closableFormItJson from '../../../assets/i18n/closableForm/it.json';
import closableFormNlGymJson from '../../../assets/i18n/closableForm/nl-gym.json';
import closableFormNlJson from '../../../assets/i18n/closableForm/nl.json';
import cragDeGymJson from '../../../assets/i18n/crag/de-gym.json';
import cragDeJson from '../../../assets/i18n/crag/de.json';
import cragEnGymJson from '../../../assets/i18n/crag/en-gym.json';
import cragEnJson from '../../../assets/i18n/crag/en.json';
import cragFrGymJson from '../../../assets/i18n/crag/fr-gym.json';
import cragFrJson from '../../../assets/i18n/crag/fr.json';
import cragItGymJson from '../../../assets/i18n/crag/it-gym.json';
import cragItJson from '../../../assets/i18n/crag/it.json';
import cragNlGymJson from '../../../assets/i18n/crag/nl-gym.json';
import cragNlJson from '../../../assets/i18n/crag/nl.json';
import lineDeGymJson from '../../../assets/i18n/line/de-gym.json';
import lineDeJson from '../../../assets/i18n/line/de.json';
import lineEnGymJson from '../../../assets/i18n/line/en-gym.json';
import lineEnJson from '../../../assets/i18n/line/en.json';
import lineFrGymJson from '../../../assets/i18n/line/fr-gym.json';
import lineFrJson from '../../../assets/i18n/line/fr.json';
import lineItGymJson from '../../../assets/i18n/line/it-gym.json';
import lineItJson from '../../../assets/i18n/line/it.json';
import lineNlGymJson from '../../../assets/i18n/line/nl-gym.json';
import lineNlJson from '../../../assets/i18n/line/nl.json';
import linePathDeGymJson from '../../../assets/i18n/linePath/de-gym.json';
import linePathDeJson from '../../../assets/i18n/linePath/de.json';
import linePathEnGymJson from '../../../assets/i18n/linePath/en-gym.json';
import linePathEnJson from '../../../assets/i18n/linePath/en.json';
import linePathFrGymJson from '../../../assets/i18n/linePath/fr-gym.json';
import linePathFrJson from '../../../assets/i18n/linePath/fr.json';
import linePathItGymJson from '../../../assets/i18n/linePath/it-gym.json';
import linePathItJson from '../../../assets/i18n/linePath/it.json';
import linePathNlGymJson from '../../../assets/i18n/linePath/nl-gym.json';
import linePathNlJson from '../../../assets/i18n/linePath/nl.json';
import mapsDeGymJson from '../../../assets/i18n/maps/de-gym.json';
import mapsDeJson from '../../../assets/i18n/maps/de.json';
import mapsEnGymJson from '../../../assets/i18n/maps/en-gym.json';
import mapsEnJson from '../../../assets/i18n/maps/en.json';
import mapsFrGymJson from '../../../assets/i18n/maps/fr-gym.json';
import mapsFrJson from '../../../assets/i18n/maps/fr.json';
import mapsItGymJson from '../../../assets/i18n/maps/it-gym.json';
import mapsItJson from '../../../assets/i18n/maps/it.json';
import mapsNlGymJson from '../../../assets/i18n/maps/nl-gym.json';
import mapsNlJson from '../../../assets/i18n/maps/nl.json';
import sectorDeGymJson from '../../../assets/i18n/sector/de-gym.json';
import sectorDeJson from '../../../assets/i18n/sector/de.json';
import sectorEnGymJson from '../../../assets/i18n/sector/en-gym.json';
import sectorEnJson from '../../../assets/i18n/sector/en.json';
import sectorFrGymJson from '../../../assets/i18n/sector/fr-gym.json';
import sectorFrJson from '../../../assets/i18n/sector/fr.json';
import sectorItGymJson from '../../../assets/i18n/sector/it-gym.json';
import sectorItJson from '../../../assets/i18n/sector/it.json';
import sectorNlGymJson from '../../../assets/i18n/sector/nl-gym.json';
import sectorNlJson from '../../../assets/i18n/sector/nl.json';
import topoImageDeGymJson from '../../../assets/i18n/topoImage/de-gym.json';
import topoImageDeJson from '../../../assets/i18n/topoImage/de.json';
import topoImageEnGymJson from '../../../assets/i18n/topoImage/en-gym.json';
import topoImageEnJson from '../../../assets/i18n/topoImage/en.json';
import topoImageFrGymJson from '../../../assets/i18n/topoImage/fr-gym.json';
import topoImageFrJson from '../../../assets/i18n/topoImage/fr.json';
import topoImageItGymJson from '../../../assets/i18n/topoImage/it-gym.json';
import topoImageItJson from '../../../assets/i18n/topoImage/it.json';
import topoImageNlGymJson from '../../../assets/i18n/topoImage/nl-gym.json';
import topoImageNlJson from '../../../assets/i18n/topoImage/nl.json';
import topoQualityDeGymJson from '../../../assets/i18n/topoQuality/de-gym.json';
import topoQualityDeJson from '../../../assets/i18n/topoQuality/de.json';
import topoQualityEnGymJson from '../../../assets/i18n/topoQuality/en-gym.json';
import topoQualityEnJson from '../../../assets/i18n/topoQuality/en.json';
import topoQualityFrGymJson from '../../../assets/i18n/topoQuality/fr-gym.json';
import topoQualityFrJson from '../../../assets/i18n/topoQuality/fr.json';
import topoQualityItGymJson from '../../../assets/i18n/topoQuality/it-gym.json';
import topoQualityItJson from '../../../assets/i18n/topoQuality/it.json';
import topoQualityNlGymJson from '../../../assets/i18n/topoQuality/nl-gym.json';
import topoQualityNlJson from '../../../assets/i18n/topoQuality/nl.json';

/**
 * Every file in src/assets/i18n. A new scope folder has to be added here.
 */
const LOCALE_FILES: Record<string, Record<string, string>> = {
  'de-gym.json': deGymJson,
  'de.json': deJson,
  'en-gym.json': enGymJson,
  'en.json': enJson,
  'fr-gym.json': frGymJson,
  'fr.json': frJson,
  'it-gym.json': itGymJson,
  'it.json': itJson,
  'nl-gym.json': nlGymJson,
  'nl.json': nlJson,
  'area/de-gym.json': areaDeGymJson,
  'area/de.json': areaDeJson,
  'area/en-gym.json': areaEnGymJson,
  'area/en.json': areaEnJson,
  'area/fr-gym.json': areaFrGymJson,
  'area/fr.json': areaFrJson,
  'area/it-gym.json': areaItGymJson,
  'area/it.json': areaItJson,
  'area/nl-gym.json': areaNlGymJson,
  'area/nl.json': areaNlJson,
  'closableForm/de-gym.json': closableFormDeGymJson,
  'closableForm/de.json': closableFormDeJson,
  'closableForm/en-gym.json': closableFormEnGymJson,
  'closableForm/en.json': closableFormEnJson,
  'closableForm/fr-gym.json': closableFormFrGymJson,
  'closableForm/fr.json': closableFormFrJson,
  'closableForm/it-gym.json': closableFormItGymJson,
  'closableForm/it.json': closableFormItJson,
  'closableForm/nl-gym.json': closableFormNlGymJson,
  'closableForm/nl.json': closableFormNlJson,
  'crag/de-gym.json': cragDeGymJson,
  'crag/de.json': cragDeJson,
  'crag/en-gym.json': cragEnGymJson,
  'crag/en.json': cragEnJson,
  'crag/fr-gym.json': cragFrGymJson,
  'crag/fr.json': cragFrJson,
  'crag/it-gym.json': cragItGymJson,
  'crag/it.json': cragItJson,
  'crag/nl-gym.json': cragNlGymJson,
  'crag/nl.json': cragNlJson,
  'line/de-gym.json': lineDeGymJson,
  'line/de.json': lineDeJson,
  'line/en-gym.json': lineEnGymJson,
  'line/en.json': lineEnJson,
  'line/fr-gym.json': lineFrGymJson,
  'line/fr.json': lineFrJson,
  'line/it-gym.json': lineItGymJson,
  'line/it.json': lineItJson,
  'line/nl-gym.json': lineNlGymJson,
  'line/nl.json': lineNlJson,
  'linePath/de-gym.json': linePathDeGymJson,
  'linePath/de.json': linePathDeJson,
  'linePath/en-gym.json': linePathEnGymJson,
  'linePath/en.json': linePathEnJson,
  'linePath/fr-gym.json': linePathFrGymJson,
  'linePath/fr.json': linePathFrJson,
  'linePath/it-gym.json': linePathItGymJson,
  'linePath/it.json': linePathItJson,
  'linePath/nl-gym.json': linePathNlGymJson,
  'linePath/nl.json': linePathNlJson,
  'maps/de-gym.json': mapsDeGymJson,
  'maps/de.json': mapsDeJson,
  'maps/en-gym.json': mapsEnGymJson,
  'maps/en.json': mapsEnJson,
  'maps/fr-gym.json': mapsFrGymJson,
  'maps/fr.json': mapsFrJson,
  'maps/it-gym.json': mapsItGymJson,
  'maps/it.json': mapsItJson,
  'maps/nl-gym.json': mapsNlGymJson,
  'maps/nl.json': mapsNlJson,
  'sector/de-gym.json': sectorDeGymJson,
  'sector/de.json': sectorDeJson,
  'sector/en-gym.json': sectorEnGymJson,
  'sector/en.json': sectorEnJson,
  'sector/fr-gym.json': sectorFrGymJson,
  'sector/fr.json': sectorFrJson,
  'sector/it-gym.json': sectorItGymJson,
  'sector/it.json': sectorItJson,
  'sector/nl-gym.json': sectorNlGymJson,
  'sector/nl.json': sectorNlJson,
  'topoImage/de-gym.json': topoImageDeGymJson,
  'topoImage/de.json': topoImageDeJson,
  'topoImage/en-gym.json': topoImageEnGymJson,
  'topoImage/en.json': topoImageEnJson,
  'topoImage/fr-gym.json': topoImageFrGymJson,
  'topoImage/fr.json': topoImageFrJson,
  'topoImage/it-gym.json': topoImageItGymJson,
  'topoImage/it.json': topoImageItJson,
  'topoImage/nl-gym.json': topoImageNlGymJson,
  'topoImage/nl.json': topoImageNlJson,
  'topoQuality/de-gym.json': topoQualityDeGymJson,
  'topoQuality/de.json': topoQualityDeJson,
  'topoQuality/en-gym.json': topoQualityEnGymJson,
  'topoQuality/en.json': topoQualityEnJson,
  'topoQuality/fr-gym.json': topoQualityFrGymJson,
  'topoQuality/fr.json': topoQualityFrJson,
  'topoQuality/it-gym.json': topoQualityItGymJson,
  'topoQuality/it.json': topoQualityItJson,
  'topoQuality/nl-gym.json': topoQualityNlGymJson,
  'topoQuality/nl.json': topoQualityNlJson,
};

/** `de-gym.json` and `crag/de.json` both belong to the locale `de`. */
function languageOf(file: string): string {
  return file.split('/').pop().slice(0, 2);
}

/**
 * Transloco substitutes `{{param}}` first, then MessageFormat compiles the
 * result. A message that does not compile throws while the template renders.
 */
function compile(language: string, message: string) {
  const substituted = message.replace(/{{\s*[\w.]+\s*}}/g, 'x');
  return new MessageFormat(language).compile(substituted);
}

describe('locale files', () => {
  it('contain only messages that MessageFormat can compile', () => {
    const broken: string[] = [];
    for (const [file, messages] of Object.entries(LOCALE_FILES)) {
      const language = languageOf(file);
      for (const [key, message] of Object.entries(messages)) {
        try {
          compile(language, message);
        } catch (error) {
          broken.push(`${file}: ${key}: ${(error as Error).message}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it.each(['de.json', 'en.json', 'fr.json', 'it.json', 'nl.json'])(
    'render the plural messages of %s with the parameters the templates pass',
    (file) => {
      const cases: [string, string][] = [
        ['posts.postList.totalComments', 'count'],
        ['comments.viewReplies', 'count'],
        ['user.charts.biggestUpgradeGrades', 'grades'],
        ['user.charts.biggestDowngradeGrades', 'grades'],
      ];
      for (const [key, param] of cases) {
        const message = compile(languageOf(file), LOCALE_FILES[file][key]);
        expect(message({ [param]: 1 })).toContain('1');
        expect(message({ [param]: 7 })).toContain('7');
      }
    },
  );

  it.each(['de.json', 'en.json', 'fr.json', 'it.json', 'nl.json'])(
    'keep the FORBIDDEN toast of %s free of image wording',
    (file) => {
      // The server answers FORBIDDEN from several endpoints, not only from
      // the image rotate and crop one, so the text must fit all of them.
      const message = LOCALE_FILES[file]['notifications.FORBIDDEN_MESSAGE'];
      expect(message).toBeTruthy();
      expect(message).not.toMatch(/bild|image|immagin|afbeelding/i);
    },
  );
});
