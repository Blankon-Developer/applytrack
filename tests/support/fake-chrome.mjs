// A small stand-in for the chrome.* APIs the service worker uses, so worker behavior can be tested
// in Node through its public message interface. Only the calls the worker makes are implemented.

export const EXTENSION_ID = "applytrack-test";
export const IGNORED = Symbol("ignored");

function event() {
  const listeners = [];
  return { listeners, addListener: (listener) => listeners.push(listener) };
}

function storageArea() {
  const items = new Map();
  const pick = (keys) => {
    if (keys === null || keys === undefined) return [...items.keys()];
    if (typeof keys === "string") return [keys];
    return Array.isArray(keys) ? keys : Object.keys(keys);
  };
  return {
    items,
    async get(keys) {
      const result = {};
      for (const key of pick(keys)) if (items.has(key)) result[key] = structuredClone(items.get(key));
      return result;
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) items.set(key, structuredClone(value));
    },
    async remove(keys) {
      for (const key of [keys].flat()) items.delete(key);
    },
  };
}

export function createFakeChrome() {
  const granted = new Set();
  const tabs = new Map();
  const alarms = new Map();
  const sentMessages = [];
  const notifications = [];
  const scriptCalls = [];
  let nextTabId = 100;

  const chrome = {
    runtime: {
      id: EXTENSION_ID,
      getURL: (path) => "chrome-extension://" + EXTENSION_ID + "/" + path.replace(/^\//, ""),
      sendMessage: async (message) => {
        sentMessages.push(message);
      },
      onMessage: event(),
      onInstalled: event(),
      onStartup: event(),
    },
    storage: { session: storageArea(), local: storageArea() },
    permissions: {
      contains: async ({ origins }) => origins.every((origin) => granted.has(origin)),
      onAdded: event(),
      onRemoved: event(),
    },
    alarms: {
      create: async (name, info) => {
        alarms.set(name, info);
      },
      clear: async (name) => alarms.delete(name),
      onAlarm: event(),
    },
    tabs: {
      get: async (id) => {
        if (!tabs.has(id)) throw new Error("No tab with id: " + id);
        return tabs.get(id);
      },
      query: async () => [...tabs.values()].filter((tab) => tab.active),
      create: async (properties) => {
        const tab = { id: nextTabId++, status: "complete", active: false, ...properties };
        tabs.set(tab.id, tab);
        return tab;
      },
      update: async (id, properties) => Object.assign(tabs.get(id), properties),
      reload: async () => {},
      remove: async (id) => {
        tabs.delete(id);
      },
      // Tests replace this to answer messages sent to a tab's content script.
      messageHandler: async () => undefined,
      sendMessage: (tabId, message, options) => chrome.tabs.messageHandler(tabId, message, options),
      onActivated: event(),
      onRemoved: event(),
      onUpdated: event(),
    },
    scripting: {
      // Tests replace this to return what a page script would have returned.
      handler: async () => [],
      executeScript: async (details) => {
        scriptCalls.push(details);
        return chrome.scripting.handler(details);
      },
      getRegisteredContentScripts: async () => [],
      registerContentScripts: async () => {},
      unregisterContentScripts: async () => {},
    },
    notifications: {
      create: async (id, options) => {
        notifications.push({ id, options });
      },
      onClicked: event(),
    },
  };

  /** Delivers a message to the worker the way Chrome does; resolves to the reply, or IGNORED. */
  function send(message, sender) {
    return new Promise((resolve) => {
      let answered = false;
      const respond = (value) => {
        answered = true;
        resolve(value);
      };
      const asynchronous = chrome.runtime.onMessage.listeners.map((listener) => listener(message, sender, respond));
      if (!answered && !asynchronous.includes(true)) resolve(IGNORED);
    });
  }

  /** Sends a dashboard request and returns its value, throwing the worker's error message on failure. */
  async function request(action, input, page = "dashboard.html") {
    const reply = await send({ type: "vault-request", action, input }, extensionSender(page));
    if (reply === IGNORED) throw new Error("The worker ignored the request.");
    if (!reply.ok) throw new Error(reply.error);
    return reply.value;
  }

  function extensionSender(page) {
    return { id: EXTENSION_ID, url: chrome.runtime.getURL(page) };
  }

  function addTab(properties) {
    const tab = { id: nextTabId++, status: "complete", active: true, ...properties };
    tabs.set(tab.id, tab);
    return tab;
  }

  /** A sender for a message from a job board's top frame, as Chrome builds it. */
  function pageSender(url, { tabId, frameId = 0, openerTabId } = {}) {
    const tab = tabId === undefined ? addTab({ url, openerTabId }) : { id: tabId, url, openerTabId };
    return { id: EXTENSION_ID, url, frameId, tab, documentId: "document-" + tab.id };
  }

  function reset() {
    granted.clear();
    tabs.clear();
    alarms.clear();
    sentMessages.length = 0;
    notifications.length = 0;
    scriptCalls.length = 0;
    chrome.storage.session.items.clear();
    chrome.storage.local.items.clear();
    chrome.scripting.handler = async () => [];
    chrome.tabs.messageHandler = async () => undefined;
  }

  return {
    chrome,
    send,
    request,
    extensionSender,
    pageSender,
    addTab,
    reset,
    grant: (origins) => origins.forEach((origin) => granted.add(origin)),
    revoke: (origins) => origins.forEach((origin) => granted.delete(origin)),
    alarms,
    sentMessages,
    notifications,
    scriptCalls,
  };
}
