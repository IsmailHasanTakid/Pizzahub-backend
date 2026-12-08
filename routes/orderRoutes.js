
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    createOrder,
    getMyOrders,
} from "../controllers/orderController.js";

const router = express.Router();

router.use(verifyToken);
router.use(verifyRole("customer"));

// Customer order history
router.get("/my-orders", getMyOrders);

// Create new order
router.post("/", createOrder);

export default router;
