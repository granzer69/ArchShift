import mongoose from "mongoose";
import { createApp } from "./app.ts";

async function main() {
  const app = createApp(process.env.ARCHSHIFT_OWNER_TOKEN ?? "");
  await mongoose.connect(
    process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/archshift",
    { serverSelectionTimeoutMS: 5000 },
  );
  const server = app.listen(3000, "127.0.0.1", () =>
    console.log("ArchShift http://127.0.0.1:3000"),
  );
  server.once("error", async () => {
    console.error("Unable to listen on 127.0.0.1:3000.");
    await mongoose.disconnect();
    process.exitCode = 1;
  });
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => server.close(() => void mongoose.disconnect()));
}

main().catch(async () => {
  console.error("ArchShift startup failed. Check owner token, database connection and configuration.");
  await mongoose.disconnect();
  process.exitCode = 1;
});
