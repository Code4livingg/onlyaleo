import { Router } from "express";
import { prisma } from "../db/prisma.js";
import { accessRouter } from "./access.routes.js";
import { adminRouter } from "./admin.routes.js";
import { ageRouter } from "./age.routes.js";
import { contentRouter } from "./content.routes.js";
import { creatorsRouter } from "./creators.routes.js";
import { discoverRouter } from "./discover.routes.js";
import { rolesRouter } from "./roles.routes.js";
import { reportsRouter } from "./reports.routes.js";
import { sessionsRouter } from "./sessions.routes.js";
import { subscriptionsRouter } from "./subscriptions.routes.js";
import { DB_UNAVAILABLE_MESSAGE, isDatabaseUnavailableError } from "../utils/dbErrors.js";

const apiRouter = Router();

apiRouter.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, service: "onlyaleo-backend", database: "ok" });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      res.status(503).json({
        ok: false,
        service: "onlyaleo-backend",
        database: "unavailable",
        error: DB_UNAVAILABLE_MESSAGE,
      });
      return;
    }

    res.status(500).json({
      ok: false,
      service: "onlyaleo-backend",
      database: "error",
      error: (error as Error).message,
    });
  }
});

apiRouter.use("/access", accessRouter);
apiRouter.use("/creators", creatorsRouter);
apiRouter.use("/content", contentRouter);
apiRouter.use("/discover", discoverRouter);
apiRouter.use("/roles", rolesRouter);
apiRouter.use("/reports", reportsRouter);
apiRouter.use("/age", ageRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/subscriptions", subscriptionsRouter);
apiRouter.use("/sessions", sessionsRouter);

export { apiRouter };
