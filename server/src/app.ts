import express, { type ErrorRequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { ApiError, fail } from "./errors.ts";
import { projects } from "./projects.ts";

const key = /^[0-9a-f]{64}$/;
export function createApp(token: string, port = 3000) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Invalid loopback port");
  const host = "127.0.0.1:" + port;
  if (!key.test(token))
    throw Error(
      "Set ARCHSHIFT_OWNER_TOKEN to 32 random bytes in lowercase hex",
    );
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  app.use((req, res, next) => {
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    });
    if (
      req.headers.host !== host ||
      req.headersDistinct.host?.length !== 1 ||
      (req.headers.origin !== undefined &&
        req.headers.origin !== "http://" + host)
    )
      fail(403, "FORBIDDEN");
    next();
  });
  app.use(
    "/api",
    (req, res, next) => {
      if (req.path !== "/health" || req.method !== "GET") {
        const auth = req.headers.authorization ?? "";
        if (
          req.headersDistinct.authorization?.length !== 1 ||
          !/^Bearer [0-9a-f]{64}$/.test(auth) ||
          !timingSafeEqual(Buffer.from(token), Buffer.from(auth.slice(7)))
        )
          fail(401, "UNAUTHENTICATED");
      }
      if (req.originalUrl.includes("?")) fail(400, "INVALID_INPUT");
      if (["GET", "HEAD", "DELETE"].includes(req.method)) {
        if (
          req.headers["transfer-encoding"] ||
          Number(req.headers["content-length"] ?? 0) > 0
        )
          fail(400, "INVALID_INPUT");
      } else if (
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
          req.headers["content-type"] ?? "",
        )
      )
        fail(415, "UNSUPPORTED_MEDIA_TYPE");
      next();
    },
    express.json({
      limit: "256kb",
      inflate: false,
      verify(_req, _res, buf) {
        new TextDecoder("utf8", { fatal: true }).decode(buf);
      },
    }),
  );
  app.get("/api/health", async (_req, res) => {
    try {
      if (!mongoose.connection.db) throw Error();
      await mongoose.connection.db.admin().ping();
    } catch {
      fail(503, "STORAGE_UNAVAILABLE");
    }
    res.json({ status: "ok" });
  });
  app.use("/api/projects", projects);
  app.use(express.static("client/dist", { etag: false }));
  app.use(() => fail(404, "NOT_FOUND"));
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    let problem: ApiError;
    if (err instanceof ApiError) problem = err;
    else if (
      err instanceof ZodError ||
      [400, 403].includes(err.status) ||
      err instanceof URIError
    )
      problem = new ApiError(400, "INVALID_INPUT");
    else if (err.status === 413)
      problem = new ApiError(413, "PAYLOAD_TOO_LARGE");
    else if (err.status === 415)
      problem = new ApiError(415, "UNSUPPORTED_MEDIA_TYPE");
    else if (
      err instanceof mongoose.mongo.MongoError ||
      err instanceof mongoose.Error
    )
      problem = new ApiError(503, "STORAGE_UNAVAILABLE");
    else problem = new ApiError(500, "INTERNAL_ERROR");
    res
      .status(problem.status)
      .json({ error: { code: problem.code, message: problem.message } });
  };
  app.use(errors);
  return app;
}
