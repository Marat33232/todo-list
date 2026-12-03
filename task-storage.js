const taskStorage = (() => {
  const key = 'task-list.tasks';

  function isTask(task) {
    return task !== null && typeof task === 'object'
      && typeof task.title === 'string' && task.title.trim() !== ''
      && typeof task.completed === 'boolean';
  }

  function read() {
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch {
      return { status: 'unavailable' };
    }

    if (raw === null) {
      return { status: 'ready', tasks: [] };
    }

    let tasks;
    try {
      tasks = JSON.parse(raw);
    } catch {
      return { status: 'corrupt' };
    }

    if (!Array.isArray(tasks) || !tasks.every(isTask)) {
      return { status: 'corrupt' };
    }
    return { status: 'ready', tasks };
  }

  function write(tasks) {
    localStorage.setItem(key, JSON.stringify(tasks));
  }

  return { read, write };
})();
