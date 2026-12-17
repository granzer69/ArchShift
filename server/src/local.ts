import { MongoMemoryServer } from "mongodb-memory-server-core";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import mongoose from "mongoose";
import { createApp } from "./app.ts";
const app = createApp(process.env.ARCHSHIFT_OWNER_TOKEN ?? "");
const dbPath = resolve(".local/data");
await mkdir(dbPath, { recursive: true });
const mongo = await MongoMemoryServer.create({
  binary: { version: "7.0.24", downloadDir: resolve(".cache/mongo") },
  instance: { dbPath, storageEngine: "wiredTiger", ip: "127.0.0.1" },
});
await mongoose.connect(mongo.getUri("archshift"));
const server = app.listen(3000, "127.0.0.1", () =>
  console.log("Local ArchShift at http://127.0.0.1:3000"),
);
async function stop() {
  server.close();
  await mongoose.disconnect();
  await mongo.stop({ doCleanup: false });
}
server.once("error", async (error) => {
  console.error(error.message);
  await stop();
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
