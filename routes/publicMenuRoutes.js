import express from "express";

import {
    getPublicMenuItems,
    getPublicMenuItemById,
    getPublicMenuCategories,
    getFeaturedMenuItems,
} from "../controllers/publicMenuController.js";

const router = express.Router();

router.get("/", getPublicMenuItems);
router.get("/categories", getPublicMenuCategories);
router.get("/featured", getFeaturedMenuItems);
router.get("/:id", getPublicMenuItemById);


export default router;