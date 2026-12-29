import { Comment } from './comment';
import { Line } from './line';
import { ObjectType } from './object';

/** Keys of `comment_args` in server/src/webargs_schemas/comment_args.py. */
const COMMENT_ARGS = ['message', 'objectId', 'objectType', 'parentId'];

const payload = {
  id: 'cm1',
  timeCreated: '2026-02-01T10:00:00',
  message: '<p>Nice</p>',
  objectType: ObjectType.Line,
  object: { id: 'l1', slug: 'l', name: 'Line' },
  parentId: 'cm0',
  rootId: 'cm0',
  createdBy: { id: 'u1', slug: 'jane', firstname: 'Jane', lastname: 'Doe' },
  replyCount: 2,
  isDeleted: false,
  reactions: [
    {
      emoji: '🔥',
      user: { id: 'u2', slug: 'max', firstname: 'Max', lastname: 'M' },
    },
  ],
};

describe('Comment', () => {
  it('deserializes the target object, author and reactions', () => {
    const comment = Comment.deserialize(payload);
    expect(comment.timeCreated).toEqual(new Date('2026-02-01T10:00:00Z'));
    expect(comment.object).toBeInstanceOf(Line);
    expect(comment.createdBy.fullname).toBe('Jane Doe');
    expect(comment.routerLinkCreatedBy).toBe('/users/jane');
    expect(comment.replyCount).toBe(2);
    expect(comment.reactions.map((r) => [r.emoji, r.user.slug])).toEqual([
      ['🔥', 'max'],
    ]);
    expect(comment.parentId).toBe('cm0');
    expect(comment.rootId).toBe('cm0');
  });

  it('handles deleted comments without author or object', () => {
    const comment = Comment.deserialize({
      id: 'cm1',
      message: '',
      isDeleted: true,
    });
    expect(comment.object).toBeNull();
    expect(comment.createdBy).toBeNull();
    expect(comment.routerLinkCreatedBy).toBeNull();
    expect(comment.replyCount).toBe(0);
    expect(comment.reactions).toEqual([]);
  });

  it('serializes a reply for creation', () => {
    const body = Comment.serializeForCreate(Comment.deserialize(payload));
    expect(Object.keys(body).sort()).toEqual(COMMENT_ARGS);
    expect(body).toEqual({
      message: '<p>Nice</p>',
      objectType: 'Line',
      objectId: 'l1',
      parentId: 'cm0',
    });
  });

  it('sends a null parent for top-level comments', () => {
    const comment = Comment.deserialize({ ...payload, parentId: undefined });
    expect(Comment.serializeForCreate(comment).parentId).toBeNull();
  });
});
