import { test, expect } from "@playwright/test";

import { randomBytes } from "node:crypto";

import { MongoMemoryServer } from "mongodb-memory-server-core";

import mongoose from "mongoose";

import { createApp } from "../server/src/app.ts";

import type { Server } from "node:http";

import { once } from "node:events";

const token = randomBytes(32).toString("hex");

let mongo: MongoMemoryServer, server: Server;

test.beforeAll(async () => {

  test.setTimeout(240000);

  mongo = await MongoMemoryServer.create({

    binary: { version: "7.0.24", downloadDir: process.cwd() + "/.cache/mongo" },

  });

  await mongoose.connect(mongo.getUri());

  server = createApp(token, 3017).listen(3017, "127.0.0.1");

  await once(server, "listening");

});

test.afterAll(async () => {

  server?.close();

  await mongoose.disconnect();

  await mongo?.stop();

});

test("keyboard architecture editing and delayed sibling report isolation", async ({ page }) => {
  test.setTimeout(60000);
  page.setDefaultTimeout(10000);
  const headers = { Authorization: `Bearer ${token}` };
  const created = await page.request.post('/api/projects', { headers, data: { name: 'Keyboard architecture' } });
  expect(created.status()).toBe(201);
  const path = '/api/projects/' + (await created.json()).id;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const activate = async (name: string) => {
    await expect(button(name)).toBeEnabled();
    await button(name).press('Enter');
  };
  const type = async (name: string, value: string) => {
    const input = page.getByLabel(name, { exact: true });
    await input.press('ControlOrMeta+a');
    await input.pressSequentially(value);
  };

  await page.goto('/');
  await type('Owner token', token);
  await activate('Sign in');
  await activate('Keyboard architecture');
  for (const name of ['Keyboard consumer', 'Keyboard dependency']) {
    await activate('Add component');
    await type('Component name', name);
    await expect(page.locator('.arch-card').filter({ hasText: name })).toBeVisible();
  }
  const consumerSelect = page.getByRole('combobox', {name:'From',exact:true});
  await consumerSelect.selectOption({label: await consumerSelect.locator('option').filter({hasText:'Keyboard consumer'}).innerText()});
  const dependencySelect = page.getByRole('combobox', {name:'To',exact:true});
  await dependencySelect.selectOption({label: await dependencySelect.locator('option').filter({hasText:'Keyboard dependency'}).innerText()});
  await activate('Connect');
  await activate('Save architecture');
  await expect(page.getByText('Architecture saved.', { exact: true })).toBeVisible();
  await expect(button('Save architecture')).toBeDisabled();
  const baseline = await page.request.get(path + '/architecture', { headers });
  const graph = await baseline.json();
  expect(graph.nodes.map((node: { label: string }) => node.label).sort()).toEqual(['Keyboard consumer', 'Keyboard dependency']);
  const consumer = graph.nodes.find((node: { label: string }) => node.label === 'Keyboard consumer');
  const dependency = graph.nodes.find((node: { label: string }) => node.label === 'Keyboard dependency');
  expect(graph.edges).toEqual([expect.objectContaining({ source: consumer.id, target: dependency.id, type: 'SYNC_API' })]);

  let tag = baseline.headers().etag;
  async function change(method: 'POST' | 'PUT', suffix: string, data: object) {
    const response = await page.request.fetch(path + suffix, { method, headers: { ...headers, 'If-Match': tag }, data });
    expect(response.status()).toBe(method === 'POST' && suffix === '/proposals' ? 201 : 200);
    tag = response.headers().etag;
    return response.json();
  }
  async function analyzed(title: string, field: 'api' | 'config') {
    const proposal = await change('POST', '/proposals', { title });
    const suffix = '/proposals/' + proposal.id;
    await change('PUT', suffix, { candidate: { ...graph, nodes: graph.nodes.map((node: { id: string, metadata: object }) => node.id === dependency.id ? { ...node, metadata: { ...node.metadata, [field]: 'v2' } } : node) } });
    const result = await change('POST', suffix + '/analyze', {});
    return { suffix, report: result.report };
  }
  const first = await analyzed('API sibling', 'api');
  const second = await analyzed('Config sibling', 'config');
  expect(first.report.binding).toEqual(second.report.binding);
  expect(first.report.changes[0].kind).toBe('API_CONTRACT_CHANGE');
  expect(second.report.changes[0].kind).toBe('CONFIG_CHANGE');

  let fetched: unknown;
  let release!: () => void;
  let finished = false;
  const releaseFirstResponse = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === path + first.suffix + '/analysis', async route => {
    try {
      const response = await route.fetch({ timeout: 10000 });
      fetched = await response.json();
      await releaseFirstResponse;
      // Navigation may abort the original fetch before this delayed response is fulfilled.
      await route.fulfill({ response }).catch(() => {});
    } finally {
      finished = true;
    }
  });

  await activate('Proposals');
  await activate('API sibling');
  try {
    await expect.poll(() => fetched).toMatchObject({ binding: second.report.binding });
    await activate('Proposals');
    await activate('Config sibling');
    await expect(page.getByRole('heading', { name: 'Config sibling' })).toBeVisible();
    const analysis = page.locator('.analysis');
    await expect(analysis).toContainText('IMPACT.CONFIG_CHANGE');
    await expect(analysis).not.toContainText('API_CONTRACT_CHANGE');
    release();
    await expect.poll(() => finished).toBe(true);
    await expect(analysis).toContainText('IMPACT.CONFIG_CHANGE');
    await expect(analysis).not.toContainText('API_CONTRACT_CHANGE');
    await button('Trace path').first().press('Enter');
    await expect(page.locator('.lit .arch-card')).toHaveCount(2);
    await expect(page.locator('.lit .arch-card').filter({ hasText: 'Keyboard dependency' })).toBeVisible();
    await expect(page.locator('.lit .arch-card').filter({ hasText: 'Keyboard consumer' })).toBeVisible();
    await activate('Proposals');
    await activate('API sibling');
    await expect(page.getByRole('heading', { name: 'API sibling' })).toBeVisible();
    await expect(analysis).toContainText('IMPACT.API_CONTRACT_CHANGE');
    await expect(analysis).not.toContainText('IMPACT.CONFIG_CHANGE');

  } finally {
    release();
  }
});
