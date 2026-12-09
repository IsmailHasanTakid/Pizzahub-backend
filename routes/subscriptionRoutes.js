import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";
import {
    createCheckoutSession,
    getMySubscription,
} from "../controllers/subscriptionController.js";

const router = express.Router();

router.post("/checkout", verifyToken, verifyRole("vendor"), createCheckoutSession);
router.get("/me", verifyToken, verifyRole("vendor"), getMySubscription);

export default router;