
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    getVendorOrders,
    getVendorStats,
    updateOrderStatus,
} from "../controllers/orderController.js";

const router = express.Router();

router.use(verifyToken);
router.use(verifyRole("vendor"));

// Get vendor dashboard statistics
router.get("/stats", getVendorStats);

// Get all orders received by the vendor
router.get("/", getVendorOrders);

// Update a specific order status
router.patch("/:id/status", updateOrderStatus);

export default router;
