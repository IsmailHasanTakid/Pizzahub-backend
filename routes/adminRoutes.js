
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    getAllUsers,
    getSingleUser,
    blockUser,
    unblockUser,
    getAdminStats,
    getAllOrders,
    getSingleOrder,
    getOrderStats,
    getAllMenuItems,
    getSingleMenuItem,
} from "../controllers/adminController.js";

const router = express.Router();

// Protect all admin routes
router.use(verifyToken);
router.use(verifyRole("admin"));

// Dashboard Statistics
router.get("/stats", getAdminStats);

// Order Statistics
router.get("/orders/stats", getOrderStats);
// Order Management
router.get("/orders", getAllOrders);
// Get Single Order
router.get("/orders/:id", getSingleOrder);
// Menu Management
router.get("/menu-items", getAllMenuItems);

router.get("/menu-items/:id", getSingleMenuItem);
// Get all users
router.get("/users", getAllUsers);

// Get single user
router.get("/users/:id", getSingleUser);

// Block user
router.patch("/users/:id/block", blockUser);

// Unblock user
router.patch("/users/:id/unblock", unblockUser);

export default router;
