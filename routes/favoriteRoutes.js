
import express from "express";

import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    getMyFavorites,
    addFavorite,
    removeFavorite,
} from "../controllers/favoriteController.js";

const router = express.Router();

// All routes require authentication and Customer role
router.use(verifyToken);
router.use(verifyRole("customer"));

// Get customer favorites
router.get("/my", getMyFavorites);

// Add favorite
router.post("/:menuItemId", addFavorite);

// Remove favorite
router.delete("/:menuItemId", removeFavorite);

export default router;
