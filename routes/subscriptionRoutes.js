import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";
import {
    createCheckoutSession,
    getMySubscription,
    getCheckoutStatus,
} from "../controllers/subscriptionController.js";

const router = express.Router();

router.post("/checkout", verifyToken, verifyRole("vendor"), createCheckoutSession);
router.get("/me", verifyToken, verifyRole("vendor"), getMySubscription);
router.get("/session/:sessionId", verifyToken, verifyRole("vendor"), getCheckoutStatus);
export default router;