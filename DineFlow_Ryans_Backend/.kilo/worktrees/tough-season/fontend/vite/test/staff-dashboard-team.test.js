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

let vite;
let envDir;
let StaffDashboardContent;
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
  ({ StaffDashboardContent } = await vite.ssrLoadModule("/src/page/staff/StaffDashboard.jsx"));
});

test.after(async () => {
  await vite?.close();
  if (envDir) await rm(envDir, { recursive: true, force: true });
});

const renderDashboard = (overrides = {}) => renderToStaticMarkup(
  React.createElement(MemoryRouter, null,
    React.createElement(StaffDashboardContent, {
      employee: { name: "Branch Manager", role: "branch-manager" },
      data: { scope: {}, kpis: {}, roleData: { teamRoster: [] }, pendingApprovals: [], alerts: [] },
      loading: false,
      error: null,
      onRefresh() {},
      ...overrides,
    })
  )
);

test("branch manager dashboard renders all four employees from the scoped roster", () => {
  const employees = [
    { _id: "employee-1", name: "Branch Employee One", role: "warehouse-operator" },
    { _id: "employee-2", name: "Branch Employee Two", role: "warehouse-operator" },
    { _id: "employee-3", name: "Branch Employee Three", role: "warehouse-manager" },
    { _id: "employee-4", name: "Branch Employee Four", role: "delivery-coordinator" },
  ];
  const markup = renderDashboard({
    data: {
      scope: {},
      kpis: {},
      roleData: { teamRoster: employees },
      teamRoster: [{ _id: "other-branch", name: "Other Branch Employee", role: "warehouse-operator" }],
      pendingApprovals: [],
      alerts: [],
    },
  });

  for (const employee of employees) assert.ok(markup.includes(employee.name), `${employee.name} should be visible`);
  assert.equal((markup.match(/Branch Employee (One|Two|Three|Four)/g) || []).length, 4);
  assert.ok(!markup.includes("Other Branch Employee"));
  assert.ok(!markup.includes("Team attendance is unavailable until a branch team is assigned."));
});

test("branch manager dashboard shows its empty state for an empty scoped roster", () => {
  const markup = renderDashboard();

  assert.ok(markup.includes("Team attendance is unavailable until a branch team is assigned."));
});

test("dashboard API errors render an error state instead of the empty roster state", () => {
  const markup = renderDashboard({
    data: null,
    error: "Cannot reach the server. Check that the backend is running, then try again.",
  });

  assert.ok(markup.includes("Unable to load dashboard"));
  assert.ok(markup.includes("Cannot reach the server."));
  assert.ok(!markup.includes("Team attendance is unavailable until a branch team is assigned."));
});
