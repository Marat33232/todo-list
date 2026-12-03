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
const retryButton = byId('retry-load');
const resetButton = byId('reset-tasks');
const operationStatus = byId('operation-status');
const removedDraft = byId('removed-task-draft');
const trashButton = byId('toggle-trash');
const trashPanel = byId('trash-panel');
const trashSearch = byId('trash-search');
const trashItems = byId('trash-items');
const trashEmpty = byId('trash-empty');
const trashError = byId('trash-error');
const trashRowTemplate = byId('trash-row-template');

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
let storedRaw;
let writing = false;
let mustRefresh = false;
let selectedGroup = allGroups.value;
let selectedFilter = 'all';
let transferMode = null;
let preview = null;
let importDraft = null;
let importSaving = false;

function groupChoices() {
  return [...state.groups.map(({ id, name }) => ({ value: id, name })), ungrouped];
}

function groupId(value) {
  return value === ungrouped.value ? null : value;
}

function groupLabel(id) {
  return id === null ? ungrouped.name : state.groups.find(group => group.id === id).name;
}

function groupExists(id) {
  return id === null || state.groups.some(group => group.id === id);
}

function fillOptions(select, choices, value) {
  select.replaceChildren(...choices.map(choice => new Option(choice.name, choice.value)));
  select.value = value;
}

function renderGroupControls() {
  const choices = groupChoices();
  const viewChoices = [allGroups, ...choices];
  fillOptions(groupView, viewChoices, selectedGroup);
  const taskTarget = taskGroup.options.length ? taskGroup.value : ungrouped.value;
  fillOptions(taskGroup, [{ value: '', name: 'Выберите группу' }, ...choices],
    groupExists(groupId(taskTarget)) ? taskTarget : '');
  taskGroupField.hidden = selectedGroup !== allGroups.value;
  taskGroup.disabled = taskGroupField.hidden;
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

function renderTrash() {
  if (trashPanel.hidden) return;
  const query = trashSearch.value.trim().toLowerCase();
  const records = state.trash.filter(task => task.title.toLowerCase().includes(query));
  const rows = document.createDocumentFragment();
  for (const [position, task] of records.entries()) {
    const row = trashRowTemplate.content.firstElementChild.cloneNode(true);
    const title = row.querySelector('.task-list__title');
    const detail = row.querySelector('.trash-task-detail');
    const restore = row.querySelector('.restore-task');
    const purge = row.querySelector('.purge-task');
    title.textContent = task.title;
    row.classList.toggle('is-completed', task.completed);
    detail.textContent = groupLabel(task.groupId) + ' · ' + (task.completed ? 'Выполнена' : 'Активна');
    restore.setAttribute('aria-label', 'Восстановить задачу «' + task.title + '»');
    purge.setAttribute('aria-label', 'Удалить навсегда задачу «' + task.title + '»');
    restore.addEventListener('click', () => removeFromTrash(task, true, position));
    purge.addEventListener('click', () => removeFromTrash(task, false, position));
    rows.append(row);
  }
  trashItems.replaceChildren(rows);
  if (records.length) {
    trashEmpty.textContent = '';
  } else {
    trashEmpty.textContent = state.trash.length ? 'Ничего не найдено.' : 'Корзина пуста.';
  }
}

async function removeFromTrash(task, restore, position) {
  if (!canEdit || writing || mustRefresh) return;
  if (!restore && !window.confirm('Удалить эту задачу навсегда?')) return;
  const trash = state.trash.filter(item => item !== task);
  const alreadyActive = restore && state.tasks.some(item => rowKey(item) === rowKey(task));
  const addBack = restore && !alreadyActive;
  const tasks = addBack ? [...state.tasks, task] : state.tasks;
  if (!await saveState({ ...state, trash, tasks }, { error: trashError })) return;

  if (addBack) renderTasks();
  renderTrash();
  renderImportPreview();
  operationStatus.textContent = alreadyActive ? 'Задача уже в списке. Сохранена текущая версия.'
    : restore ? 'Задача восстановлена.' : 'Задача удалена навсегда.';
  if (!trashPanel.hidden) {
    const row = trashItems.children[position] ?? trashItems.lastElementChild;
    const selector = restore ? '.restore-task' : '.purge-task';
    (row?.querySelector(selector) ?? trashSearch).focus();
  }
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
    if (!row.isConnected) {
      removedDraft.replaceChildren();
      titleInput.focus();
      return;
    }
    editForm.hidden = true;
    editButton.focus();
  }

  async function applyTasks(nextState, focusSelector, error = storageMessage) {
    const position = Array.from(taskRows.querySelectorAll('[data-task-key]')).indexOf(row);
    if (!await saveState(nextState, { error })) return false;
    renderTasks();
    renderImportPreview();
    restoreRowFocus(task, focusSelector, position);
    return true;
  }

  checkbox.addEventListener('change', async () => {
    const completed = checkbox.checked;
    checkbox.checked = task.completed;
    const tasks = state.tasks.map(item => item === task ? { ...task, completed } : item);
    await applyTasks({ ...state, tasks }, 'input[type=checkbox]');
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
    if (!row.isConnected || !title.trim()) return;
    if (title === task.title) {
      closeEditor();
      return;
    }
    const tasks = state.tasks.map(item => item === task ? { ...task, title } : item);
    applyTasks({ ...state, tasks }, '.edit-task', editError);
  });
  removeButton.addEventListener('click', async () => {
    if (state.trash.length >= taskStorage.maxTrash) {
      if (await saveState(state, { checkOnly: true })) {
        storageMessage.textContent = 'Корзина заполнена. Удалите ненужные записи из корзины и повторите.';
      }
      return;
    }

    const tasks = state.tasks.filter(item => item !== task);
    const trash = [task, ...state.trash.filter(item => rowKey(item) !== rowKey(task))];
    if (await applyTasks({ ...state, tasks, trash }, '.remove-task')) {
      renderTrash();
      operationStatus.textContent = 'Задача перемещена в корзину.';
    }
  });
  return row;
}

function restoreEditor(editor, key, title) {
  if (!editor) return null;
  const task = state.tasks.find(item => rowKey(item) === key);
  if (!task) {
    editor.querySelector('button[type=submit]').disabled = true;
    editor.querySelector('.inline-error').textContent = 'Задача удалена. Текст черновика можно скопировать.';
    removedDraft.replaceChildren(editor);
    return editor.querySelector('input');
  }

  const row = Array.from(taskRows.querySelectorAll('[data-task-key]')).find(row => row.dataset.taskKey === key);
  const form = row.querySelector('.task-edit');
  const input = form.querySelector('input');
  form.hidden = false;
  input.value = title;
  return input;
}

function loadTasks() {
  const editor = taskRows.querySelector('.task-edit:not([hidden])');
  const editKey = editor?.closest('[data-task-key]').dataset.taskKey;
  const editTitle = editor?.querySelector('input').value;
  const result = taskStorage.read();
  canEdit = result.status === 'ready';
  state = result.state ?? taskStorage.empty();
  storedRaw = result.raw;
  mustRefresh = false;
  needsMigration = Boolean(result.needsMigration);
  titleInput.disabled = !canEdit;
  addButton.disabled = !canEdit;
  copyButton.disabled = !canEdit;
  pasteButton.disabled = !canEdit;
  trashButton.disabled = !canEdit;
  workspace.hidden = !canEdit;
  storageActions.hidden = canEdit;
  retryButton.textContent = 'Повторить загрузку';
  resetButton.hidden = result.status !== 'corrupt';
  storageMessage.textContent = loadMessages[result.status];
  if (!canEdit) {
    trashPanel.hidden = true;
    trashButton.setAttribute('aria-expanded', 'false');
    return null;
  }

  const oldGroup = selectedGroup;
  if (selectedGroup !== allGroups.value && !groupExists(groupId(selectedGroup))) {
    selectedGroup = allGroups.value;
    taskGroup.value = '';
  }
  const invalidTarget = preview && !groupExists(preview.destination);
  if (invalidTarget) {
    preview = null;
    importDraft = null;
  }
  if (transferMode === 'import' && (invalidTarget || oldGroup !== selectedGroup)) {
    importTarget.value = '';
    transferError.textContent = 'Группа назначения больше недоступна. Выберите группу для импорта.';
  }
  const editedTask = editor && state.tasks.find(task => rowKey(task) === editKey);
  if (editedTask && selectedFilter !== 'all' && editedTask.completed !== (selectedFilter === 'done')) {
    selectFilter('all');
  }
  renderGroupControls();
  renderTasks();
  trashError.textContent = '';
  renderTrash();
  const restoredEditor = restoreEditor(editor, editKey, editTitle);
  updateTransferPanel();
  return (preview ? confirmImport : null) ?? restoredEditor ?? (trashPanel.hidden ? null : trashSearch)
    ?? (transferMode === 'import' ? (importTarget.disabled ? importText : importTarget)
      : transferMode === 'copy' ? copySource : titleInput);
}

async function saveState(nextState, {
  error = storageMessage,
  message = 'Не удалось сохранить изменения. Повторите действие.',
  checkOnly = false,
} = {}) {
  if (mustRefresh || writing) return false;
  writing = true;
  try {
    const result = await taskStorage.write(nextState, storedRaw, checkOnly);
    if (result.status === 'conflict') {
      mustRefresh = true;
      storageMessage.textContent = 'Список изменился в другой вкладке. Обновите список и повторите действие.';
      retryButton.textContent = 'Обновить список';
      storageActions.hidden = false;
      resetButton.hidden = true;
      retryButton.focus();
      return false;
    }
    if (result.status === 'unsupported') {
      error.textContent = 'Без блокировки вкладок сохранение недоступно. Откройте список по HTTPS или на 127.0.0.1 в браузере с поддержкой Web Locks.';
      return false;
    }
    storedRaw = result.raw;
  } catch {
    error.textContent = message;
    return false;
  } finally {
    writing = false;
  }

  if (!checkOnly) {
    state = nextState;
    needsMigration = false;
  }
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
  importDraft = null;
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

function setImportSaving(saving) {
  importSaving = saving;
  for (const control of [
    copyButton, pasteButton, groupView,
    ...groupButtons.querySelectorAll('button'),
    ...previewPanel.querySelectorAll('button'),
  ]) {
    control.disabled = saving;
  }
  confirmImport.textContent = saving ? 'Сохраняем…' : 'Подтвердить импорт';
}

async function copyGroup(id) {
  if (mustRefresh || writing) return;
  operationStatus.textContent = '';
  const error = transferMode === 'copy' ? transferError : storageMessage;
  error.textContent = '';
  const source = groupLabel(id);
  const text = groupTransfer.encode(source, state.tasks, id);
  // Persist IDs on legacy reads. For all other lists, check freshness without rewriting.
  const checked = saveState(state, {
    error,
    checkOnly: !needsMigration,
    message: needsMigration
      ? 'Не удалось сохранить данные для переноса. Повторите копирование.'
      : 'Не удалось проверить актуальность списка. Повторите копирование.',
  });
  try {
    if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
      // Start the clipboard request during the click, but release no text until the check succeeds.
      const data = checked.then(fresh => {
        if (!fresh) throw new Error('Copy check failed');
        return new Blob([text], { type: 'text/plain' });
      });
      data.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': data })]);
    } else {
      if (!await checked) return;
      await navigator.clipboard.writeText(text);
    }
  } catch {
    if (!await checked) return;
    error.textContent = 'Не удалось скопировать группу. Проверьте доступ к буферу обмена и повторите.';
    return;
  }
  if (transferMode === 'copy') closeTransfer();
  storageMessage.textContent = '';
  operationStatus.textContent = 'Скопирована группа «' + source + '».';
}

function importPlan(draft) {
  const { snapshot, destination, seen } = draft;
  const missing = groupTransfer.additions(snapshot, state.tasks, destination);
  const missingIds = new Set(missing.map(task => task.id));
  // Keep the IDs already present in this destination for the lifetime of the pasted draft.
  for (const task of snapshot.tasks) {
    if (!missingIds.has(task.id)) seen.add(task.id);
  }
  const candidates = missing.filter(task => !seen.has(task.id));
  const trashIds = new Set(state.trash.filter(task => task.groupId === destination).map(task => task.id));
  const additions = candidates.filter(task => !trashIds.has(task.id));
  return {
    additions,
    existing: snapshot.tasks.length - missing.length,
    skipped: missing.length - candidates.length,
    inTrash: candidates.length - additions.length,
  };
}

function renderImportPreview() {
  if (!preview) return;
  const { snapshot, destination } = preview;
  const { additions, existing, skipped, inTrash } = importPlan(preview);
  byId('preview-source').textContent = snapshot.source;
  byId('preview-target').textContent = groupLabel(destination);
  byId('preview-new').textContent = String(additions.length);
  byId('preview-existing').textContent = String(existing);
  byId('preview-trash-label').hidden = inTrash === 0;
  byId('preview-trash').hidden = inTrash === 0;
  byId('preview-trash').textContent = String(inTrash);
  if (skipped) transferError.textContent = 'Задачи, удалённые в другой вкладке, пропущены: ' + skipped + '.';
}

retryButton.addEventListener('click', () => {
  loadTasks()?.focus();
});
trashButton.addEventListener('click', () => {
  const opening = trashPanel.hidden;
  trashPanel.hidden = !opening;
  trashButton.setAttribute('aria-expanded', String(opening));
  if (opening) {
    renderTrash();
    trashSearch.focus();
  }
});
trashSearch.addEventListener('input', renderTrash);
resetButton.addEventListener('click', async () => {
  if (!window.confirm('Удалить повреждённые данные и создать пустой список?')) return;
  if (await saveState(taskStorage.empty(), { message: 'Не удалось сбросить повреждённый список. Повторите сброс.' })) {
    loadTasks()?.focus();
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
groupForm.addEventListener('submit', async event => {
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
  if (!await saveState({ ...state, groups: [...state.groups, group] }, { error: groupError })) return;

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
taskForm.addEventListener('submit', async event => {
  event.preventDefault();
  const title = titleInput.value;
  if (!canEdit || !title.trim()) return;

  const destination = selectedGroup === allGroups.value ? taskGroup.value : selectedGroup;
  if (!destination) {
    taskGroup.focus();
    storageMessage.textContent = 'Выберите группу для новой задачи.';
    return;
  }
  const task = { id: taskStorage.createId(), groupId: groupId(destination), title, completed: false };
  if (await saveState({ ...state, tasks: [...state.tasks, task] })) {
    if (selectedFilter === 'done') selectFilter('all');
    renderTasks();
    renderImportPreview();
    if (titleInput.value === title) titleInput.value = '';
  }
  if (!mustRefresh) titleInput.focus();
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
  const text = importText.value;
  const snapshot = groupTransfer.decode(text);
  if (!snapshot) {
    transferError.textContent = 'Текст не похож на снимок группы. Скопируйте группу и вставьте снимок целиком.';
    importText.focus();
    return;
  }
  const target = selectedGroup === allGroups.value ? importTarget.value : selectedGroup;
  if (!target) return;
  const destination = groupId(target);
  transferError.textContent = '';
  if (importDraft?.text !== text || importDraft.destination !== destination) {
    importDraft = { text, snapshot, destination, seen: new Set() };
  }
  preview = importDraft;
  updateTransferPanel();
  byId('back-to-paste').focus();
});
byId('back-to-paste').addEventListener('click', () => {
  preview = null;
  transferError.textContent = '';
  updateTransferPanel();
  importText.focus();
});
confirmImport.addEventListener('click', async () => {
  if (!canEdit || !preview || importSaving || writing || mustRefresh) return;
  const draft = preview;
  const { snapshot, destination } = draft;
  if (!groupExists(destination)) return;
  const { additions: tasks, skipped, inTrash } = importPlan(draft);
  const hadConfirmFocus = document.activeElement === confirmImport;
  transferError.textContent = '';
  setImportSaving(true);
  let saved;
  try {
    saved = await saveState({ ...state, tasks: [...state.tasks, ...tasks] }, {
      error: transferError,
      message: 'Не удалось сохранить импорт. Повторите подтверждение.',
      checkOnly: tasks.length === 0,
    });
  } finally {
    setImportSaving(false);
  }
  if (!saved) {
    if (hadConfirmFocus && document.activeElement === document.body) confirmImport.focus();
    return;
  }

  const name = groupLabel(destination);
  if (tasks.length > 0) renderTasks();
  if (preview === draft) closeTransfer();
  if (snapshot.tasks.length === 0) {
    operationStatus.textContent = 'В снимке группы «' + snapshot.source + '» нет задач.';
  } else if (skipped || inTrash) {
    operationStatus.textContent = 'Группа «' + name + '». Добавлено задач: ' + tasks.length
      + '. Пропущено удалённых задач: ' + (skipped + inTrash) + '.';
  } else {
    operationStatus.textContent = tasks.length > 0
      ? 'Группа «' + name + '». Добавлено задач: ' + tasks.length + '.'
      : 'Все задачи из снимка уже есть в группе «' + name + '».';
  }
});

loadTasks();
