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

test("create, model, branch, analyze, review, merge and inspect persisted history", async ({

  page,

}) => {

  const errors: string[] = [];

  page.on("pageerror", (err) => errors.push(err.message));

  page.on("dialog", (d) => d.accept());

  const button = (name: string) =>

    page.getByRole("button", { name, exact: true });

  const click = async (name: string) => button(name).click({ timeout: 10000 });

  const signIn = async () => {

    await page.getByLabel("Owner token").fill(token);

    await click("Sign in");

  };

  await page.goto("/");
  await page.screenshot({path:"test-results/sign-in.png"});
  await page.getByLabel("Owner token").fill("invalid");
  await click("Sign in");
  await expect(page.getByRole("alert")).toContainText("64-character");
  await signIn();
  await expect(button("New project")).toBeVisible();
  await page.screenshot({path:"test-results/empty.png"});

  await click("New project");

  await page.getByLabel("Project name", { exact: true }).fill("Commerce");

  await page.getByRole("dialog").getByRole("button",{name:"Create project"}).click();

  await click("Load example");

  await click("Save architecture");

  await expect(page.locator(".arch-card")).toHaveCount(5);

  await page.screenshot({ path: "test-results/studio.png", fullPage: true });
  await click("Add component");
  await expect(page.locator(".arch-card")).toHaveCount(6);
  await click("Registry");
  await expect(page.getByRole("dialog")).toContainText("Discard unsaved edits?");
  await click("Keep editing");
  await expect(page.locator(".arch-card")).toHaveCount(6);
  await click("Discard draft");
  await expect(page.locator(".arch-card")).toHaveCount(5);

  await click("Registry")

  for (const [entity,name] of [["contract","Prevent cycles"],["journey","Checkout"],["test","Checkout smoke"]]) {

    await click("Add "+entity)

    await page.locator('.rp form input[name=name]').fill(name)

    if(entity==="journey"){

      for(const label of ["Storefront","Order service"]){

        const selector=page.getByLabel("Next component")

        const option=await selector.locator("option").filter({hasText:label}).getAttribute("value")

        await selector.selectOption(option!)

        await click("Append step")

      }

    }

    if(entity==="test") await page.getByLabel("Checkout",{exact:true}).check()

    await click("Save "+entity)

    await click("Confirm registry edit")

    await expect(page.getByRole('button',{name:'Edit '+name,exact:true})).toBeVisible()

  }

  await page.screenshot({path:"test-results/registry.png",fullPage:true});
  await click("Baseline")

  await click("New proposal");

  await page.getByLabel("Proposal title").fill("Version checkout API");

  await click("Create proposal");

  await click("Confirm freeze and branch");

  await page.locator(".arch-card").filter({ hasText: "Order service" }).click();

  await page.getByLabel("api", { exact: true }).fill("v2");

  await click("Save candidate");

  // Introduce a circular dependency and demonstrate the actual blocked review gate.
  const from = page.getByRole("combobox", { name: "From", exact: true });
  const to = page.getByRole("combobox", { name: "To", exact: true });
  await from.selectOption(await from.locator("option").filter({hasText:"Order service"}).getAttribute("value") ?? "");
  await to.selectOption(await to.locator("option").filter({hasText:"Storefront"}).getAttribute("value") ?? "");
  await click("Connect");
  await click("Save candidate");
  await click("Analyze");
  await expect(page.getByText("Contract findings block approval and merge.")).toBeVisible();
  await expect(page.locator(".analysis")).toContainText("CONTRACT.NO_CYCLES");
  await click("Submit for review");
  await expect(button("Approve")).toBeDisabled();
  await expect(button("Merge")).toHaveCount(0);
  await page.screenshot({path:"test-results/blocked.png",fullPage:true});
  const inspect = page.getByRole("combobox", {name:"Inspect"});
  await inspect.selectOption(await inspect.locator("option").filter({hasText:/Order service.*Storefront.*SYNC_API/}).getAttribute("value") ?? "");
  await click("Remove dependency");
  await click("Save candidate");

  let reports=0

  await page.route('**/proposals/*/analysis',async route=>{

    const response=await route.fetch()

    if(++reports===1) {

      await route.fulfill({response,headers:{...response.headers(),etag:'"9999"'}})

    }else await route.fulfill({response})

  })

  await click("Analyze");

  await expect(page.getByText(/Semantic changes\s+\u00b7\s+1/)).toBeVisible();

  await expect(page.locator(".analysis")).toContainText(

    "IMPACT.API_CONTRACT_CHANGE",

  );

  expect(reports).toBeGreaterThanOrEqual(2)

  await expect(page.locator('.analysis')).toContainText('Checkout smoke')

  await expect(page.locator('.analysis')).toContainText(/Affected journeys\s+\u00b7\s+1/)

  await button('Trace path').first().click()

  await expect(page.locator('.lit .arch-card')).toHaveCount(2)

  await click('Exit evidence view')

  await page.getByText(/Implementation blueprint/).click();
  await page.screenshot({ path: "test-results/review.png", fullPage: true });

  await click("Submit for review");

  await click("Approve");

  await click("Merge");

  await click("Confirm merge");

  await expect(page.getByText("Merged", { exact: true }).first()).toBeVisible();

  await page.reload();

  await signIn();

  await click("Commerce");

  await click("Version history");

  for (const version of [1, 2]) {

    await click("Version " + version);

    await page

      .locator(".arch-card")

      .filter({ hasText: "Order service" })

      .click();

    await expect(page.getByLabel("api", { exact: true })).toHaveValue(

      "v" + version,

    );

  }

  await page.screenshot({path:"test-results/history.png",fullPage:true});
  await page.setViewportSize({ width: 390, height: 844 });

  await expect

    .poll(() =>

      page.evaluate(

        () => document.documentElement.scrollWidth <= window.innerWidth,

      ),

    )

    .toBe(true);

  expect(errors).toEqual([]);

});
