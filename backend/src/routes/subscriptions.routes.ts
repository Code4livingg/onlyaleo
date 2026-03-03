import { Router } from "express";
import { verifySubscriptionOrPpvPurchase } from "../controllers/subscriptions.controller.js";

const subscriptionsRouter = Router();

subscriptionsRouter.post("/verify", verifySubscriptionOrPpvPurchase);

export { subscriptionsRouter };
