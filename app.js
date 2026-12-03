const byId = id => document.getElementById(id);
const workspace = byId('workspace');
const taskForm = document.querySelector('.task-form');
const titleInput = byId('task-title');
const addButton = taskForm.querySelector('button');
const taskGroupField = byId('task-group-field');
const taskGroup = byId('task-group');
const groupButtons = byId('group-buttons');
const groupView = byId('group-view');
const newGroupButton = byId('new-group');
const groupForm = byId('group-form');
const groupNameInput = byId('group-name');
const groupError = byId('group-error');
const currentGroupHeading = byId('current-group-heading');
const taskRows = byId('task-rows');
const rowTemplate = byId('task-row-template');
const emptyHint = document.querySelector('.task-list__empty');
const filterButtons = document.querySelectorAll('[data-filter]');
const storageMessage = document.querySelector('.storage-message');
const storageActions = document.querySelector('.storage-actions');
const resetButton = byId('reset-tasks');
const operationStatus = byId('operation-status');

const transferPanel = byId('transfer-panel');
const transferError = byId('transfer-error');
const copyButton = byId('copy-group');
const pasteButton = byId('paste-list');
const copyForm = byId('copy-form');
const copySource = byId('copy-source');
const importForm = byId('import-form');
const importTarget = byId('import-target');
const importTargetField = byId('import-target-field');
const importTargetNote = byId('import-target-note');
const importText = byId('import-text');
const previewPanel = byId('import-preview');
const confirmImport = byId('confirm-import');

const allGroups = { value: 'all', name: 'Все группы' };
const ungrouped = { value: 'ungrouped', name: 'Без группы' };
const loadMessages = {
  ready: '',
  unavailable: 'Не удалось загрузить список. Повторите загрузку, чтобы продолжить работу.',
  corrupt: 'Сохранённый список повреждён. Можно повторить загрузку или сбросить список.',
};

let state = taskStorage.empty();
let canEdit = false;
let needsMigration = false;
let selectedGroup = allGroups.value;
let selectedFilter = 'all';
let transferMode = null;
let preview = null;

function groupChoices() {
  return [...state.groups.map(({ id, name }) => ({ value: id, name })), ungrouped];
}

function groupId(value) {
  return value === ungrouped.value ? null : value;
}

function groupLabel(id) {
  return id === null ? ungrouped.name : state.groups.find(group => group.id === id).name;
}

function fillOptions(select, choices, value) {
  select.replaceChildren(...choices.map(choice => new Option(choice.name, choice.value)));
  select.value = value;
}

function renderGroupControls() {
  const choices = groupChoices();
  const viewChoices = [allGroups, ...choices];
  fillOptions(groupView, viewChoices, selectedGroup);
  fillOptions(taskGroup, choices, taskGroup.value || ungrouped.value);
  taskGroupField.hidden = selectedGroup !== allGroups.value;
  currentGroupHeading.hidden = selectedGroup === allGroups.value;
  currentGroupHeading.textContent = currentGroupHeading.hidden ? '' : groupLabel(groupId(selectedGroup));

  groupButtons.replaceChildren(...viewChoices.map(choice => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.groupView = choice.value;
    button.textContent = choice.name;
    button.setAttribute('aria-pressed', String(selectedGroup === choice.value));
    button.addEventListener('click', () => {
      selectGroup(choice.value);
      groupButtons.querySelector('[aria-pressed=true]').focus();
    });
    return button;
  }));
  byId('group-count').textContent = state.groups.length + ' / ' + taskStorage.maxGroups;
  const limitReached = state.groups.length === taskStorage.maxGroups;
  newGroupButton.disabled = limitReached;
  newGroupButton.textContent = limitReached ? 'Лимит групп' : '+ Новая группа';
}

function selectGroup(value) {
  if (selectedGroup === value) return;
  selectedGroup = value;
  operationStatus.textContent = '';
  renderGroupControls();
  renderTasks();

  if (transferMode === 'copy') {
    closeTransfer(false);
  } else if (transferMode === 'import') {
    preview = null;
    transferError.textContent = '';
    updateTransferPanel();
  }
}

function selectFilter(value) {
  selectedFilter = value;
  for (const button of filterButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === value));
  }
}

function rowKey(task) {
  return (task.groupId ?? ungrouped.value) + ':' + task.id;
}

function renderTasks() {
  const showAll = selectedGroup === allGroups.value;
  const visibleGroups = showAll ? groupChoices() : groupChoices().filter(group => group.value === selectedGroup);
  const rowsByGroup = new Map(visibleGroups.map(group => [groupId(group.value), []]));
  let hasTasksInView = false;

  for (const task of state.tasks) {
    const rows = rowsByGroup.get(task.groupId);
    if (!rows) continue;

    hasTasksInView = true;
    if (selectedFilter === 'all' || task.completed === (selectedFilter === 'done')) {
      rows.push(createTaskRow(task));
    }
  }

  const sections = document.createDocumentFragment();
  for (const group of visibleGroups) {
    const rows = rowsByGroup.get(groupId(group.value));
    if (rows.length === 0) continue;

    const section = document.createElement('section');
    const list = document.createElement('ul');
    list.className = 'task-list__items';
    list.setAttribute('role', 'list');
    for (const row of rows) list.append(row);
    if (showAll) {
      const heading = document.createElement('h3');
      heading.textContent = group.name;
      section.append(heading);
    }
    section.append(list);
    sections.append(section);
  }
  emptyHint.hidden = sections.childElementCount > 0;
  emptyHint.textContent = hasTasksInView
    ? 'Нет задач с выбранным статусом.'
    : 'Пока задач нет. Введите название первой задачи.';
  taskRows.replaceChildren(sections);
}

function restoreRowFocus(task, selector, oldPosition) {
  const rows = Array.from(taskRows.querySelectorAll('[data-task-key]'));
  const sameRow = rows.find(row => row.dataset.taskKey === rowKey(task));
  const nextRow = sameRow ?? rows[oldPosition] ?? rows.at(-1);
  (nextRow?.querySelector(selector) ?? titleInput).focus();
}

function createTaskRow(task) {
  const row = rowTemplate.content.firstElementChild.cloneNode(true);
  row.dataset.taskKey = rowKey(task);
  row.classList.toggle('is-completed', task.completed);

  const checkbox = row.querySelector('input[type=checkbox]');
  const editButton = row.querySelector('.edit-task');
  const removeButton = row.querySelector('.remove-task');
  const editForm = row.querySelector('.task-edit');
  const editInput = editForm.querySelector('input');
  const editError = editForm.querySelector('.inline-error');
  row.querySelector('.task-list__title').textContent = task.title;
  checkbox.checked = task.completed;
  editButton.setAttribute('aria-label', 'Изменить задачу «' + task.title + '»');
  removeButton.setAttribute('aria-label', 'Удалить задачу «' + task.title + '»');

  function closeEditor() {
    editForm.hidden = true;
    editButton.focus();
  }

  function applyTasks(nextTasks, focusSelector, error = storageMessage) {
    const position = Array.from(taskRows.querySelectorAll('[data-task-key]')).indexOf(row);
    if (!saveState({ ...state, tasks: nextTasks }, { error })) return false;
    renderTasks();
    renderImportPreview();
    restoreRowFocus(task, focusSelector, position);
    return true;
  }

  checkbox.addEventListener('change', () => {
    const nextTasks = state.tasks.map(item => item === task ? { ...task, completed: checkbox.checked } : item);
    if (!applyTasks(nextTasks, 'input[type=checkbox]')) checkbox.checked = task.completed;
  });
  editButton.addEventListener('click', () => {
    const openEditor = taskRows.querySelector('.task-edit:not([hidden])');
    if (openEditor && openEditor !== editForm) openEditor.hidden = true;
    editForm.hidden = false;
    editError.textContent = '';
    editInput.value = task.title;
    editInput.focus();
    editInput.select();
  });
  editForm.querySelector('button[type=button]').addEventListener('click', closeEditor);
  editForm.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeEditor();
  });
  editForm.addEventListener('submit', event => {
    event.preventDefault();
    const title = editInput.value;
    if (!title.trim()) return;
    if (title === task.title) {
      closeEditor();
      return;
    }
    const nextTasks = state.tasks.map(item => item === task ? { ...task, title } : item);
    applyTasks(nextTasks, '.edit-task', editError);
  });
  removeButton.addEventListener('click', () => {
    applyTasks(state.tasks.filter(item => item !== task), '.remove-task');
  });
  return row;
}

function loadTasks() {
  const result = taskStorage.read();
  canEdit = result.status === 'ready';
  state = result.state ?? taskStorage.empty();
  needsMigration = Boolean(result.needsMigration);
  titleInput.disabled = !canEdit;
  addButton.disabled = !canEdit;
  copyButton.disabled = !canEdit;
  pasteButton.disabled = !canEdit;
  workspace.hidden = !canEdit;
  storageActions.hidden = canEdit;
  resetButton.hidden = result.status !== 'corrupt';
  storageMessage.textContent = loadMessages[result.status];
  if (canEdit) {
    renderGroupControls();
    renderTasks();
  }
}

function saveState(nextState, {
  error = storageMessage,
  message = 'Не удалось сохранить изменения. Повторите действие.',
} = {}) {
  try {
    taskStorage.write(nextState);
  } catch {
    error.textContent = message;
    return false;
  }

  state = nextState;
  needsMigration = false;
  storageMessage.textContent = '';
  error.textContent = '';
  return true;
}

function showGroupForm(open, focus = true) {
  newGroupButton.setAttribute('aria-expanded', String(open));
  groupForm.hidden = !open;
  groupError.textContent = '';
  if (focus) (open ? groupNameInput : newGroupButton).focus();
}

function updateTransferPanel() {
  const copying = transferMode === 'copy';
  const importing = transferMode === 'import';
  transferPanel.hidden = !transferMode;
  workspace.classList.toggle('has-transfer', Boolean(transferMode));
  copyForm.hidden = !copying;
  importForm.hidden = !importing || Boolean(preview);
  previewPanel.hidden = !importing || !preview;
  copyButton.setAttribute('aria-expanded', String(copying));
  pasteButton.setAttribute('aria-expanded', String(importing));
  byId('transfer-title').textContent = copying
    ? 'Скопировать группу'
    : preview ? 'Предпросмотр импорта' : 'Вставить список';

  if (copying) {
    fillOptions(copySource, [{ value: '', name: 'Выберите группу' }, ...groupChoices()], copySource.value);
  }
  if (importing) {
    const chooseTarget = selectedGroup === allGroups.value;
    importTargetField.hidden = !chooseTarget;
    importTarget.disabled = !chooseTarget;
    importTargetNote.hidden = chooseTarget;
    if (chooseTarget) {
      fillOptions(importTarget, [{ value: '', name: 'Выберите группу' }, ...groupChoices()], importTarget.value);
    } else {
      importTargetNote.textContent = 'Группа назначения — «' + groupLabel(groupId(selectedGroup)) + '».';
    }
    renderImportPreview();
  }
}

function closeTransfer(restoreFocus = true) {
  const trigger = transferMode === 'copy' ? copyButton : pasteButton;
  transferMode = null;
  preview = null;
  importForm.reset();
  copyForm.reset();
  copySource.value = '';
  importTarget.value = '';
  transferError.textContent = '';
  updateTransferPanel();
  if (restoreFocus) trigger.focus();
}

function openTransfer(mode) {
  closeTransfer(false);
  transferMode = mode;
  operationStatus.textContent = '';
  updateTransferPanel();
  if (mode === 'copy') {
    copySource.focus();
  } else {
    (importTarget.disabled ? importText : importTarget).focus();
  }
}

async function copyGroup(id) {
  operationStatus.textContent = '';
  const error = transferMode === 'copy' ? transferError : storageMessage;
  error.textContent = '';
  const source = groupLabel(id);
  // Persist the IDs assigned on legacy reads before sharing them with another browser.
  if (needsMigration && !saveState(state, { error, message: 'Не удалось сохранить данные для переноса. Повторите копирование.' })) {
    return;
  }
  try {
    await navigator.clipboard.writeText(groupTransfer.encode(source, state.tasks, id));
  } catch {
    error.textContent = 'Не удалось скопировать группу. Проверьте доступ к буферу обмена и повторите.';
    return;
  }
  if (transferMode === 'copy') closeTransfer();
  storageMessage.textContent = '';
  operationStatus.textContent = 'Скопирована группа «' + source + '».';
}

function renderImportPreview() {
  if (!preview) return;
  const { snapshot, destination } = preview;
  const additions = groupTransfer.additions(snapshot, state.tasks, destination);
  byId('preview-source').textContent = snapshot.source;
  byId('preview-target').textContent = groupLabel(destination);
  byId('preview-new').textContent = String(additions.length);
  byId('preview-existing').textContent = String(snapshot.tasks.length - additions.length);
}

byId('retry-load').addEventListener('click', () => {
  loadTasks();
  if (canEdit) titleInput.focus();
});
resetButton.addEventListener('click', () => {
  if (!window.confirm('Удалить повреждённые данные и создать пустой список?')) return;
  if (saveState(taskStorage.empty(), { message: 'Не удалось сбросить повреждённый список. Повторите сброс.' })) {
    loadTasks();
    if (canEdit) titleInput.focus();
  }
});

groupView.addEventListener('change', () => selectGroup(groupView.value));
// Match the group controls' breakpoint in styles.css.
const mobileGroupLayout = window.matchMedia('(max-width: 40rem)');
function moveGroupFocus(event) {
  const isMobile = mobileGroupLayout.matches;
  const fromSelect = event.currentTarget === groupView;
  if (event.relatedTarget || fromSelect === isMobile) return;

  // The hidden control blurs before the browser finishes clearing focus.
  queueMicrotask(() => {
    if (document.activeElement !== document.body || mobileGroupLayout.matches !== isMobile) return;
    const visibleControl = isMobile ? groupView : groupButtons.querySelector('[aria-pressed=true]');
    visibleControl?.focus();
  });
}
groupButtons.addEventListener('focusout', moveGroupFocus);
groupView.addEventListener('focusout', moveGroupFocus);
newGroupButton.addEventListener('click', () => showGroupForm(groupForm.hidden));
byId('cancel-group').addEventListener('click', () => showGroupForm(false));
groupForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!canEdit || state.groups.length >= taskStorage.maxGroups) return;

  const name = groupNameInput.value.trim();
  if (!taskStorage.validGroupName(name)) {
    groupError.textContent = 'Введите название группы, отличное от «Все группы» и «Без группы».';
    return;
  }
  if (state.groups.some(group => taskStorage.nameKey(group.name) === taskStorage.nameKey(name))) {
    groupError.textContent = 'Группа с таким названием уже есть.';
    return;
  }

  const group = { id: taskStorage.createId(), name };
  if (!saveState({ ...state, groups: [...state.groups, group] }, { error: groupError })) return;

  groupForm.reset();
  showGroupForm(false, false);
  selectGroup(group.id);
  titleInput.focus();
});

for (const button of filterButtons) {
  button.addEventListener('click', () => {
    selectFilter(button.dataset.filter);
    renderTasks();
  });
}
taskForm.addEventListener('submit', event => {
  event.preventDefault();
  const title = titleInput.value;
  if (!canEdit || !title.trim()) return;

  const destination = selectedGroup === allGroups.value ? taskGroup.value : selectedGroup;
  const task = { id: taskStorage.createId(), groupId: groupId(destination), title, completed: false };
  if (saveState({ ...state, tasks: [...state.tasks, task] })) {
    if (selectedFilter === 'done') selectFilter('all');
    renderTasks();
    renderImportPreview();
    titleInput.value = '';
  }
  titleInput.focus();
});

copyButton.addEventListener('click', () => {
  if (!canEdit) return;
  if (selectedGroup === allGroups.value) {
    if (transferMode === 'copy') closeTransfer();
    else openTransfer('copy');
  } else {
    copyGroup(groupId(selectedGroup));
  }
});
pasteButton.addEventListener('click', () => {
  if (!canEdit) return;
  if (transferMode === 'import') closeTransfer();
  else openTransfer('import');
});
copyForm.addEventListener('submit', event => {
  event.preventDefault();
  if (canEdit && copySource.value) copyGroup(groupId(copySource.value));
});
for (const id of ['cancel-copy', 'cancel-import', 'cancel-preview']) {
  byId(id).addEventListener('click', () => closeTransfer());
}

importText.addEventListener('input', () => { transferError.textContent = ''; });
importForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!canEdit) return;
  const snapshot = groupTransfer.decode(importText.value);
  if (!snapshot) {
    transferError.textContent = 'Текст не похож на снимок группы. Скопируйте группу и вставьте снимок целиком.';
    importText.focus();
    return;
  }
  const target = selectedGroup === allGroups.value ? importTarget.value : selectedGroup;
  if (!target) return;
  transferError.textContent = '';
  preview = { snapshot, destination: groupId(target) };
  updateTransferPanel();
  byId('back-to-paste').focus();
});
byId('back-to-paste').addEventListener('click', () => {
  preview = null;
  transferError.textContent = '';
  updateTransferPanel();
  importText.focus();
});
confirmImport.addEventListener('click', () => {
  if (!canEdit || !preview) return;
  const { snapshot, destination } = preview;
  const tasks = groupTransfer.additions(snapshot, state.tasks, destination);
  if (tasks.length > 0 && !saveState({ ...state, tasks: [...state.tasks, ...tasks] }, {
    error: transferError,
    message: 'Не удалось сохранить импорт. Повторите подтверждение.',
  })) return;

  const name = groupLabel(destination);
  if (tasks.length > 0) renderTasks();
  closeTransfer();
  if (snapshot.tasks.length === 0) {
    operationStatus.textContent = 'В снимке группы «' + snapshot.source + '» нет задач.';
  } else {
    operationStatus.textContent = tasks.length > 0
      ? 'Группа «' + name + '». Добавлено задач: ' + tasks.length + '.'
      : 'Все задачи из снимка уже есть в группе «' + name + '».';
  }
});

loadTasks();
