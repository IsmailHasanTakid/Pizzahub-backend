
import express from "express";

import {
    getPublicMenuItems,
} from "../controllers/publicMenuController.js";

const router = express.Router();

// Get all available menu items
router.get("/", getPublicMenuItems);

export default router;
