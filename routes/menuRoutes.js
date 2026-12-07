
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";
import upload from "../middleware/upload.js";
import checkMenuLimit from "../middleware/checkMenuLimit.js";
import {
    createMenuItem,
    getMenuItems,
    getSingleMenuItem,
    updateMenuItem,
    deleteMenuItem,
} from "../controllers/menuController.js";

const router = express.Router();

// All routes require authentication and Vendor role
router.use(verifyToken);
router.use(verifyRole("vendor"));

// Get all menu items and create a new menu item
router.route("/")
    .get(getMenuItems)
    .post(checkMenuLimit, upload.single("image"), createMenuItem);

// Get, update and delete a specific menu item
router.route("/:id")
    .get(getSingleMenuItem)
    .patch(upload.single("image"), updateMenuItem)
    .delete(deleteMenuItem);

export default router;
