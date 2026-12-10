import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    createReview,
    getVendorReviews,
    getItemReviews,
    getMyReviews,
    replyToReview,
} from "../controllers/reviewController.js";

const router = express.Router();

// Public (verifyToken এর আগে)
router.get("/item/:menuItemId", getItemReviews);

router.use(verifyToken);

router.post("/", verifyRole("customer"), createReview);
router.get("/my", verifyRole("customer"), getMyReviews);
router.get("/vendor", verifyRole("vendor"), getVendorReviews);
router.patch("/:id/reply", verifyRole("vendor"), replyToReview);

export default router;