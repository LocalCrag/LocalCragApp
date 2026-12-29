import { Crag } from './crag';
import { ModeratorTask } from './moderator-task';
import { ObjectType } from './object';

/** `moderator_task_args` / `moderator_task_update_args` in server/src/webargs_schemas/moderator_task_args.py. */
const CREATE_ARGS = [
  'assignedToId',
  'description',
  'objectId',
  'objectType',
  'title',
];
const UPDATE_ARGS = ['assignedToId', 'description', 'title'];

const user = (id: string) => ({ id, slug: id, firstname: id, lastname: 'X' });

const payload = {
  id: 't1',
  timeCreated: '2026-03-01T09:00:00',
  title: 'Fix topo',
  description: 'Line 3 is off',
  completed: true,
  timeFinished: '2026-03-02T10:30:00',
  createdBy: user('creator'),
  assignedTo: user('assignee'),
  finishedBy: user('finisher'),
  objectType: ObjectType.Crag,
  objectId: 'c1',
  object: { id: 'c1', slug: 'fj', name: 'FJ' },
};

describe('ModeratorTask', () => {
  it('deserializes users, the target and the finish time', () => {
    const task = ModeratorTask.deserialize(payload);
    expect(task.timeFinished).toEqual(new Date('2026-03-02T10:30:00Z'));
    expect(task.createdBy.slug).toBe('creator');
    expect(task.assignedTo.slug).toBe('assignee');
    expect(task.finishedBy.slug).toBe('finisher');
    expect(task.object).toBeInstanceOf(Crag);
    expect(task.objectType).toBe(ObjectType.Crag);
    expect(task.completed).toBe(true);
  });

  it('defaults missing users, target and finish time to null', () => {
    const task = ModeratorTask.deserialize({
      id: 't1',
      title: 'T',
      objectType: ObjectType.Line,
      objectId: 'l1',
    });
    expect(task.createdBy).toBeNull();
    expect(task.assignedTo).toBeNull();
    expect(task.finishedBy).toBeNull();
    expect(task.object).toBeNull();
    expect(task.timeFinished).toBeNull();
  });

  it('serializes create and update bodies', () => {
    const task = ModeratorTask.deserialize(payload);
    const create = ModeratorTask.serializeForCreate(task);
    expect(Object.keys(create).sort()).toEqual(CREATE_ARGS);
    expect(create).toEqual({
      title: 'Fix topo',
      description: 'Line 3 is off',
      objectType: 'Crag',
      objectId: 'c1',
      assignedToId: 'assignee',
    });
    const update = ModeratorTask.serializeForUpdate(task);
    expect(Object.keys(update).sort()).toEqual(UPDATE_ARGS);
    expect(update.assignedToId).toBe('assignee');
  });

  it('sends a null assignee for unassigned tasks', () => {
    const task = ModeratorTask.deserialize({ ...payload, assignedTo: null });
    expect(ModeratorTask.serializeForCreate(task).assignedToId).toBeNull();
    expect(ModeratorTask.serializeForUpdate(task).assignedToId).toBeNull();
  });
});
