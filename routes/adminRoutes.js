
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
    approveMenuItem,
    rejectMenuItem,
    updateMenuItemStatus,
    deleteAdminMenuItem,
    getMenuStats,
    getOrderStatusHistory,
    getRecentOrders,
    getRecentUsers,
    getAllTransactions,
    getAdminActivityLogs,
} from "../controllers/adminController.js";
import { updateAdminOrderStatus } from "../controllers/orderController.js";
const router = express.Router();

// Protect all admin routes
router.use(verifyToken);
router.use(verifyRole("admin"));


// ========================================
// DASHBOARD
// ========================================

router.get("/stats", getAdminStats);
router.get("/recent-users", getRecentUsers);
router.get("/recent-orders", getRecentOrders);


// ========================================
// ORDER MANAGEMENT
// ========================================

router.get("/orders/stats", getOrderStats);
router.get("/orders", getAllOrders);
router.get("/orders/:id/status-history", getOrderStatusHistory);
router.get("/orders/:id", getSingleOrder);
router.patch("/orders/:id/status", updateAdminOrderStatus);
router.get("/transactions", getAllTransactions);

// ========================================
// MENU MANAGEMENT
// ========================================

router.get("/menu-items/stats", getMenuStats);
router.get("/menu-items", getAllMenuItems);
router.get("/menu-items/:id", getSingleMenuItem);

router.patch("/menu-items/:id/approve", approveMenuItem);
router.patch("/menu-items/:id/reject", rejectMenuItem);
router.patch("/menu-items/:id/status", updateMenuItemStatus);
router.delete("/menu-items/:id", deleteAdminMenuItem);


// ========================================
// USER MANAGEMENT
// ========================================

router.get("/users", getAllUsers);
router.get("/users/:id", getSingleUser);

router.patch("/users/:id/block", blockUser);
router.patch("/users/:id/unblock", unblockUser);


// ========================================
// ADMIN ACTIVITY LOGS
// ========================================

router.get("/activity-logs", getAdminActivityLogs);


export default router;
