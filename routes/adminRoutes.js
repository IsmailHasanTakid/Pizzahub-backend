
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    getAllUsers,
} from "../controllers/adminController.js";

const router = express.Router();

// Protect all admin routes
router.use(verifyToken);
router.use(verifyRole("admin"));

// Get all users
router.get("/users", getAllUsers);

export default router;
