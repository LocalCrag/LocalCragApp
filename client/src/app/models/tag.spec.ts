import { ObjectType } from './object';
import { RockExplorerFeature } from './rock-explorer-feature';
import { Searchable } from './searchable';
import { Tag } from './tag';

describe('Tag', () => {
  it('builds a tag from a Rock Explorer feature picked in the tag input', () => {
    const feature = Object.assign(new RockExplorerFeature(), {
      id: 'feature-1',
      title: 'Hidden block',
    });

    const tag = Tag.fromSearchable(Searchable.fromObject(feature));

    expect(tag.object).toBe(feature);
    expect(Tag.serialize(tag)).toEqual({
      objectType: ObjectType.RockExplorerFeature,
      objectId: 'feature-1',
    });
  });
});
