import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/auth.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { attendanceRouter } from "./modules/attendance/attendance.routes.js";
import { timetableRouter } from "./modules/timetable/timetable.routes.js";
import { noticesRouter } from "./modules/notices/notices.routes.js";
import { vaultRouter } from "./modules/vault/vault.routes.js";
import { grievancesRouter } from "./modules/grievances/grievances.routes.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { assistantRouter } from "./modules/assistant/assistant.routes.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(","), credentials: true }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/v1/health", (_req, res) => {
    res.json({ status: "ok", service: "campusos-api" });
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/attendance", attendanceRouter);
  app.use("/api/v1/timetable", timetableRouter);
  app.use("/api/v1/notices", noticesRouter);
  app.use("/api/v1/vault", vaultRouter);
  app.use("/api/v1/grievances", grievancesRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/assistant", assistantRouter);

  app.use(errorHandler);
  return app;
}
