const taskForm = document.querySelector('.task-form');
const titleInput = document.getElementById('task-title');
const addButton = taskForm.querySelector('button');
const taskList = document.querySelector('.task-list__items');
const emptyHint = document.querySelector('.task-list__empty');
const storageMessage = document.querySelector('.storage-message');
const storageActions = document.querySelector('.storage-actions');
const retryButton = document.getElementById('retry-load');
const resetButton = document.getElementById('reset-tasks');

const loadMessages = {
  ready: '',
  unavailable: 'Не удалось загрузить список. Повторите загрузку, чтобы продолжить работу.',
  corrupt: 'Сохранённый список повреждён. Можно повторить загрузку или сбросить список.',
};

let tasks = [];
let canEdit = false;

function renderTasks() {
  const rows = document.createDocumentFragment();
  tasks.forEach((task, index) => rows.append(createTaskRow(task, index)));
  taskList.replaceChildren(rows);
  emptyHint.hidden = !canEdit || tasks.length > 0;
}

function createTaskRow(task, index) {
  const row = document.createElement('li');
  row.classList.toggle('is-completed', task.completed);

  const label = document.createElement('label');
  label.className = 'task-list__label';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = task.completed;

  const title = document.createElement('span');
  title.className = 'task-list__title';
  title.textContent = task.title;
  label.append(checkbox, title);

  const removeButton = document.createElement('button');
  removeButton.className = 'secondary-button';
  removeButton.type = 'button';
  removeButton.textContent = 'Удалить';
  removeButton.setAttribute('aria-label', `Удалить задачу «${task.title}»`);

  checkbox.addEventListener('change', () => {
    const completed = checkbox.checked;
    const nextTasks = tasks.slice();
    nextTasks[index] = { ...tasks[index], completed };

    if (saveTasks(nextTasks)) {
      row.classList.toggle('is-completed', completed);
    } else {
      checkbox.checked = tasks[index].completed;
    }
  });

  removeButton.addEventListener('click', () => {
    const nextTasks = tasks.filter((_, taskIndex) => taskIndex !== index);
    if (saveTasks(nextTasks)) {
      renderTasks();
      const nextRow = taskList.children[index] ?? taskList.lastElementChild;
      const focusTarget = nextRow?.querySelector('button') ?? titleInput;
      focusTarget.focus();
    }
  });

  row.append(label, removeButton);
  return row;
}

function loadTasks() {
  const result = taskStorage.read();
  canEdit = result.status === 'ready';
  tasks = result.tasks ?? [];

  titleInput.disabled = !canEdit;
  addButton.disabled = !canEdit;
  storageActions.hidden = canEdit;
  resetButton.hidden = result.status !== 'corrupt';
  storageMessage.textContent = loadMessages[result.status];
  renderTasks();
}

function saveTasks(nextTasks, errorMessage = 'Не удалось сохранить изменения. Повторите действие.') {
  try {
    taskStorage.write(nextTasks);
  } catch {
    storageMessage.textContent = errorMessage;
    return false;
  }

  tasks = nextTasks;
  storageMessage.textContent = '';
  return true;
}

retryButton.addEventListener('click', () => {
  loadTasks();
  if (canEdit) {
    titleInput.focus();
  }
});

resetButton.addEventListener('click', () => {
  if (!window.confirm('Удалить повреждённые данные и создать пустой список?')) {
    return;
  }

  if (saveTasks([], 'Не удалось сбросить повреждённый список. Повторите сброс.')) {
    loadTasks();
    if (canEdit) {
      titleInput.focus();
    }
  }
});

taskForm.addEventListener('submit', (event) => {
  event.preventDefault();

  const title = titleInput.value;
  if (!canEdit || !title.trim()) {
    return;
  }

  if (saveTasks([...tasks, { title, completed: false }])) {
    renderTasks();
    titleInput.value = '';
  }
  titleInput.focus();
});

loadTasks();
