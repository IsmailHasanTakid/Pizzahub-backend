import express from "express";

import {
    getPublicMenuItems,
    getPublicMenuItemById,
    getPublicMenuCategories,
} from "../controllers/publicMenuController.js";

const router = express.Router();

router.get("/", getPublicMenuItems);
router.get("/categories", getPublicMenuCategories);
router.get("/:id", getPublicMenuItemById);

export default router;