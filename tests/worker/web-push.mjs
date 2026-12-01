import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../../public/portal-sw.js", import.meta.url), "utf8");
const origin = "https://club.example";
const message = {
  title: "Club Tennis Agramunt",
  body: "Esta es una notificación de prueba del portal.",
  url: "/es/socis",
};

function loadWorker() {
  const listeners = new Map();
  const calls = { notification: null, open: [], focused: [], windows: [], closed: false };
  const self = {
    location: { origin },
    registration: {
      async showNotification(title, options) { calls.notification = { title, options }; },
    },
    clients: {
      async matchAll() { return calls.windows; },
      async openWindow(url) { calls.open.push(url); },
    },
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  runInNewContext(script, { self, URL });
  async function dispatch(type, event) {
    let done;
    listeners.get(type)({ ...event, waitUntil(promise) { done = promise; } });
    await done;
  }
  return {
    calls,
    push: (data) => dispatch("push", { data: { json: () => data } }),
    click: (url) => dispatch("notificationclick", {
      notification: { close() { calls.closed = true; }, data: { url } },
    }),
  };
}

test("Web Push displays the translated notification and opens the member portal", async () => {
  const worker = loadWorker();
  await worker.push(message);
  assert.equal(worker.calls.notification.title, message.title);
  assert.equal(worker.calls.notification.options.body, message.body);
  assert.equal(worker.calls.notification.options.data.url, message.url);
  await worker.click(message.url);
  assert.equal(worker.calls.closed, true);
  assert.deepEqual(worker.calls.open, [origin + message.url]);

  worker.calls.windows.push({
    url: origin + message.url + "?section=account",
    async focus() { worker.calls.focused.push(this.url); },
  });
  await worker.click(message.url);
  assert.deepEqual(worker.calls.focused, [origin + message.url + "?section=account"]);
  assert.equal(worker.calls.open.length, 1);
});

test("the service worker ignores push and click destinations outside the portal", async () => {
  const worker = loadWorker();
  await worker.push({ ...message, url: "//other.example/es/socis" });
  await worker.click("//other.example/es/socis");
  assert.equal(worker.calls.notification, null);
  assert.equal(worker.calls.open.length, 0);
});

test("a match result notification navigates the open portal to that match", async () => {
  const worker = loadWorker();
  const match = "/es/socis?section=matches&booking=10000000-0000-4000-8000-000000000001";
  const url = match + "&revision=1796052600000#match-result";
  await worker.push({ ...message, url });
  assert.equal(worker.calls.notification.options.tag, match);

  worker.calls.windows.push({
    url: origin + match + "&revision=1796052500000#match-result",
    async navigate(target) {
      return { async focus() { worker.calls.focused.push(target); } };
    },
  });
  await worker.click(url);
  assert.deepEqual(worker.calls.focused, [origin + url]);
  assert.deepEqual(worker.calls.open, []);
});

test("a booking reminder is displayed and opens the booking with no portal window", async () => {
  const worker = loadWorker();
  const booking = "10000000-0000-4000-8000-000000000001";
  const url = "/es/socis?section=bookings#booking-" + booking;
  await worker.push({ ...message, url });
  assert.equal(worker.calls.notification.options.tag, booking + ":reminder");
  await worker.click(url);
  assert.deepEqual(worker.calls.open, [origin + url]);
});
