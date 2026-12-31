// Only share simultaneous reads of public data. Never retain a result or error.
export function publicReads() {
  const pending = new Map();
  return (store, resource, parameters, load) => {
    const key = JSON.stringify([store, resource, parameters]);
    if (!pending.has(key)) {
      const request = Promise.resolve()
        .then(load)
        .finally(() => pending.delete(key));
      pending.set(key, request);
    }
    return pending.get(key);
  };
}
