const groupTransfer = (() => {
  const format = 'task-list/group';
  const version = 1;

  function encode(source, tasks, groupId) {
    const records = tasks.filter(task => task.groupId === groupId)
      .map(({ id, title, completed }) => ({ id, title, completed }));
    return JSON.stringify({ format, version, source, tasks: records }, null, 2);
  }

  function decode(text) {
    let snapshot;
    try {
      snapshot = JSON.parse(text);
    } catch {
      return null;
    }

    if (snapshot?.format !== format || snapshot.version !== version
        || !(snapshot.source === 'Без группы' || taskStorage.validGroupName(snapshot.source))
        || !Array.isArray(snapshot.tasks)) {
      return null;
    }

    const ids = new Set();
    for (const task of snapshot.tasks) {
      if (!taskStorage.isTaskRecord(task) || ids.has(task.id)) return null;
      ids.add(task.id);
    }
    return snapshot;
  }

  function additions(snapshot, tasks, groupId) {
    const existing = new Set(tasks.filter(task => task.groupId === groupId).map(task => task.id));
    return snapshot.tasks.filter(task => !existing.has(task.id))
      .map(({ id, title, completed }) => ({ id, title, completed, groupId }));
  }

  return { encode, decode, additions };
})();
