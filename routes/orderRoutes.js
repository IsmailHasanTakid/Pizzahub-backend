import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    createOrder,
    getMyOrders,
    getSingleCustomerOrder,
    cancelCustomerOrder,
    getCustomerStats,
} from "../controllers/orderController.js";

const router = express.Router();

router.use(verifyToken);
router.use(verifyRole("customer"));

// Customer order history
router.get("/my-orders", getMyOrders);

router.get("/stats", getCustomerStats);

// Cancel a pending order
router.patch("/:id/cancel", cancelCustomerOrder);

// Single order details
router.get("/:id", getSingleCustomerOrder);

// Create new order
router.post("/", createOrder);

export default router;