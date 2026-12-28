// A storage is any object with read() and write(value).

export function createMemoryStorage(initialValue = null) {
  let stored = initialValue;
  return {
    read: () => stored,
    write: (value) => {
      stored = value;
    },
  };
}

// Stores one value as JSON in the browser. If the browser refuses (private mode,
// storage full) or the text is damaged, the value lives in memory instead.
export function createBrowserStorage(key, getBackend = () => window.localStorage) {
  const memory = createMemoryStorage();
  return {
    read: () => {
      try {
        const text = getBackend().getItem(key);
        return text === null ? memory.read() : JSON.parse(text);
      } catch {
        return memory.read();
      }
    },
    write: (value) => {
      memory.write(value);
      try {
        getBackend().setItem(key, JSON.stringify(value));
      } catch {
        // The value stays available in memory until the page is closed.
      }
    },
  };
}
