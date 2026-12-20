import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";
import { clearSessionAndNotify, logoutFromNavbar } from "../src/utils/logout.js";

let vite;
let envDir;
let AccountMenu;
const frontendRoot = fileURLToPath(new URL("..", import.meta.url));

test.before(async () => {
  envDir = await mkdtemp(join(tmpdir(), "ryans-vite-test-"));
  vite = await createServer({
    appType: "custom",
    configFile: false,
    envDir,
    logLevel: "silent",
    root: frontendRoot,
    server: { middlewareMode: true },
  });
  ({ default: AccountMenu } = await vite.ssrLoadModule("/src/componant/AccountMenu.jsx"));
});

test.after(async () => {
  await vite?.close();
  if (envDir) await rm(envDir, { recursive: true, force: true });
});

test("profile menu renders safely when user fields are absent", () => {
  const markup = renderToStaticMarkup(
    React.createElement(MemoryRouter, null,
      React.createElement(AccountMenu, { userInfo: {}, onClose() {}, onLogout() {} })
    )
  );

  assert.match(markup, /My Profile/);
  assert.match(markup, /My Orders/);
  assert.match(markup, /Logout/);
  assert.doesNotMatch(markup, /Staff Portal/);
});

test("logout clears the local session and calls the API with the captured token", async () => {
  const calls = [];
  let sessionCleared = false;
  await clearSessionAndNotify({
    token: "session-token",
    clearSession: () => { sessionCleared = true; },
    requestLogout: async (token) => { calls.push(token); },
    onError: (error) => { throw error; },
  });

  assert.equal(sessionCleared, true);
  assert.deepEqual(calls, ["session-token"]);
});

test("logout still completes if the API fails and navbar redirects home", async () => {
  const actions = [];
  logoutFromNavbar({
    logout: () => clearSessionAndNotify({
      token: "session-token",
      clearSession: () => actions.push("clear"),
      requestLogout: () => {
        actions.push("api");
        return Promise.reject(new Error("offline"));
      },
      onError: () => actions.push("api-error"),
    }),
    closeMenu: () => actions.push("close"),
    navigate: (path, options) => actions.push({ path, options }),
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(actions, [
    "close",
    "clear",
    "api",
    { path: "/", options: { replace: true } },
    "api-error",
  ]);
});
