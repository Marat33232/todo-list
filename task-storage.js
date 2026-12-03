const taskStorage = (() => {
  const key = 'task-list.tasks';
  const maxGroups = 10;
  const maxTrash = 1000;
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const reservedNames = ['все группы', 'без группы'];

  function empty() {
    return { version: 2, groups: [], tasks: [], trash: [] };
  }

  function nameKey(name) {
    return name.trim().toLowerCase();
  }

  function validGroupName(name) {
    return typeof name === 'string' && name === name.trim()
      && name.length > 0 && !reservedNames.includes(nameKey(name));
  }

  function hasTaskFields(task) {
    return task !== null && typeof task === 'object'
      && typeof task.title === 'string' && task.title.trim() !== ''
      && typeof task.completed === 'boolean';
  }

  function isId(id) {
    return typeof id === 'string' && idPattern.test(id);
  }

  function isTaskRecord(task) {
    return hasTaskFields(task) && isId(task.id);
  }

  function isCurrentState(state) {
    if (state?.version !== 2 || !Array.isArray(state.groups) || !Array.isArray(state.tasks)
        || !Array.isArray(state.trash) || state.groups.length > maxGroups || state.trash.length > maxTrash) {
      return false;
    }

    const groupIds = new Set([null]);
    const names = new Set();
    for (const group of state.groups) {
      if (!isId(group?.id) || !validGroupName(group.name)
          || groupIds.has(group.id) || names.has(nameKey(group.name))) {
        return false;
      }
      groupIds.add(group.id);
      names.add(nameKey(group.name));
    }

    // Older clients can import a record still in the trash. Each list must stay unique.
    for (const records of [state.tasks, state.trash]) {
      const taskIdsByGroup = new Map([...groupIds].map(id => [id, new Set()]));
      for (const task of records) {
        if (!isTaskRecord(task) || !groupIds.has(task.groupId)) return false;
        const taskIds = taskIdsByGroup.get(task.groupId);
        if (taskIds.has(task.id)) return false;
        taskIds.add(task.id);
      }
    }
    return true;
  }

  function createId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  function read() {
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch {
      return { status: 'unavailable' };
    }

    if (raw === null) return { status: 'ready', state: empty(), raw };

    let stored;
    try {
      stored = JSON.parse(raw);
    } catch {
      return { status: 'corrupt', raw };
    }

    if (Array.isArray(stored) && stored.every(hasTaskFields)) {
      const tasks = stored.map(({ title, completed }) => ({
        id: createId(), groupId: null, title, completed,
      }));
      return { status: 'ready', state: { ...empty(), tasks }, needsMigration: true, raw };
    }

    const state = stored?.version === 2 && !Object.hasOwn(stored, 'trash') ? { ...stored, trash: [] } : stored;
    if (isCurrentState(state)) return { status: 'ready', state, raw };
    return { status: 'corrupt', raw };
  }

  async function write(state, expected, checkOnly) {
    if (!navigator.locks?.request) return { status: 'unsupported' };
    const raw = checkOnly ? expected : JSON.stringify(state);
    return navigator.locks.request(key, () => {
      if (localStorage.getItem(key) !== expected) return { status: 'conflict' };
      if (!checkOnly) localStorage.setItem(key, raw);
      return { status: 'saved', raw };
    });
  }

  return { empty, read, write, createId, isTaskRecord, maxGroups, maxTrash, validGroupName, nameKey };
})();
