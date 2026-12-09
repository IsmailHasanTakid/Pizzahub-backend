
import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import {
    getMyProfile,
    updateMyProfile,
} from "../controllers/profileController.js";

const router = express.Router();

// All profile routes require authentication
router.use(verifyToken);

// Get logged-in user's profile
router.get("/me", getMyProfile);

// Update logged-in user's profile
router.patch("/me", updateMyProfile);

export default router;
