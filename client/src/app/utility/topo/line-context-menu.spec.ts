import { MenuItem } from '../../modules/shared/models/menu-item';
import { TodoPriority } from '../../enums/todo-priority';
import {
  buildLineContextMenuItems,
  LineContextMenuActions,
  LineContextMenuLabels,
  LineContextMenuState,
} from './line-context-menu';

const labels: LineContextMenuLabels = {
  openInNewTab: 'open',
  addTodo: 'add',
  onTodoList: 'on-list',
  highPriority: 'high',
  mediumPriority: 'medium',
  lowPriority: 'low',
  addAscent: 'tick',
  lineClimbed: 'climbed',
  highlightOnImage: 'highlight',
  removeHighlight: 'remove',
};

function actions(): LineContextMenuActions {
  return {
    openInNewTab: vi.fn().mockName('openInNewTab'),
    addTodo: vi.fn().mockName('addTodo'),
    openTodoList: vi.fn().mockName('openTodoList'),
    tick: vi.fn().mockName('tick'),
    toggleHighlight: vi.fn().mockName('toggleHighlight'),
  };
}

function item(items: MenuItem[], id: string): MenuItem | undefined {
  return items.find((entry) => entry.id === id);
}

function menu(state: Partial<LineContextMenuState>, menuActions = actions()) {
  return {
    items: buildLineContextMenuItems(
      {
        loggedIn: true,
        isTodo: false,
        ticked: false,
        highlighted: false,
        publicationStatus: 'published',
        ...state,
      },
      labels,
      menuActions,
    ),
    actions: menuActions,
  };
}

describe('topo line context menu', () => {
  it('offers tick to a logged-out visitor when soft gating is on', () => {
    const built = menu({ loggedIn: false, softGating: true });
    expect(item(built.items, 'line-add-todo')).toBeUndefined();
    const tick = item(built.items, 'line-tick');
    expect(tick?.label).toBe('tick');
    tick?.command?.({} as never);
    expect(built.actions.tick).toHaveBeenCalled();
  });

  it('offers open and highlight to a logged-out visitor', () => {
    const built = menu({ loggedIn: false });
    expect(built.items.map((entry) => entry.id)).toEqual([
      'line-open-in-new-tab',
      'line-highlight',
    ]);
  });

  it('adds a published line with the chosen priority', () => {
    const built = menu({});
    const addTodo = item(built.items, 'line-add-todo');
    const medium = item(addTodo?.items ?? [], 'line-todo-priority-medium');
    medium?.command?.({} as never);
    expect(built.actions.addTodo).toHaveBeenCalledTimes(1);
    expect(built.actions.addTodo).toHaveBeenCalledWith(TodoPriority.MEDIUM);
    expect(item(built.items, 'line-tick')?.disabled).toBeFalsy();
  });

  it('opens the todo list when the line is already a todo', () => {
    const built = menu({ isTodo: true });
    expect(item(built.items, 'line-add-todo')).toBeUndefined();
    item(built.items, 'line-on-todo-list')?.command?.({} as never);
    expect(built.actions.openTodoList).toHaveBeenCalled();
  });

  it('disables tick when the line is already climbed', () => {
    const built = menu({ ticked: true });
    const tick = item(built.items, 'line-tick');
    expect(tick?.label).toBe('climbed');
    expect(tick?.disabled).toBe(true);
    expect(item(built.items, 'line-add-todo')).toBeUndefined();
  });

  it('hides todo on an archived line and keeps tick', () => {
    const built = menu({ publicationStatus: 'archived' });
    expect(item(built.items, 'line-add-todo')).toBeUndefined();
    expect(item(built.items, 'line-tick')?.label).toBe('tick');
  });

  it('disables tick on a project when gym mode has no suggestions', () => {
    const built = menu({ gymMode: true, gradeValue: -1 });
    const tick = item(built.items, 'line-tick');
    expect(tick?.disabled).toBe(true);
    expect(tick?.command).toBeUndefined();
  });

  it('hides todo and disables tick on a draft', () => {
    const built = menu({ publicationStatus: 'draft' });
    expect(item(built.items, 'line-add-todo')).toBeUndefined();
    const tick = item(built.items, 'line-tick');
    expect(tick?.disabled).toBe(true);
    expect(tick?.command).toBeUndefined();
    tick?.command?.({} as never);
    expect(built.actions.tick).not.toHaveBeenCalled();
  });

  it('toggles the highlight label', () => {
    const built = menu({ highlighted: true });
    const highlight = item(built.items, 'line-highlight');
    expect(highlight?.label).toBe('remove');
    highlight?.command?.({} as never);
    expect(built.actions.toggleHighlight).toHaveBeenCalled();
  });
});
