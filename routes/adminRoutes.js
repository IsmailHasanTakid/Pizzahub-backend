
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
    hideMenuItem,
    restoreMenuItem,
    getMenuStats,
    updateAdminOrderStatus,
    getOrderStatusHistory,
    getRecentOrders,
    getRecentUsers,
    getAdminActivityLogs,
} from "../controllers/adminController.js";

const router = express.Router();

// Protect all admin routes
router.use(verifyToken);
router.use(verifyRole("admin"));

// Dashboard Statistics
router.get("/stats", getAdminStats);
router.get("/recent-users", getRecentUsers);
router.get("/recent-orders", getRecentOrders);
// Order Statistics
router.get("/orders/stats", getOrderStats);
// Order Management
router.get("/orders", getAllOrders);

router.get("/orders/:id/status-history", getOrderStatusHistory);
// Get Single Order
router.get("/orders/:id", getSingleOrder);
router.patch("/orders/:id/status", updateAdminOrderStatus);
router.get("/menu-items/stats", getMenuStats);
router.get("/menu-items", getAllMenuItems);
router.get("/menu-items/:id", getSingleMenuItem);

router.patch("/menu-items/:id/hide", hideMenuItem);
router.patch("/menu-items/:id/restore", restoreMenuItem);
// Get all users
router.get("/users", getAllUsers);


router.get("/activity-logs", getAdminActivityLogs);
// Get single user
router.get("/users/:id", getSingleUser);

// Block user
router.patch("/users/:id/block", blockUser);

// Unblock user
router.patch("/users/:id/unblock", unblockUser);

export default router;
