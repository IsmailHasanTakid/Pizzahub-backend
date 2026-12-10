
import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import {
    getMyProfile,
    updateMyProfile,
    updateMyProfileImage,
} from "../controllers/profileController.js";
import upload from "../middleware/upload.js";
const router = express.Router();

// All profile routes require authentication
router.use(verifyToken);
// Upload profile image
router.patch(
    "/image",
    upload.single("image"),
    updateMyProfileImage
);
// Get logged-in user's profile
router.get("/me", getMyProfile);

// Update logged-in user's profile
router.patch("/me", updateMyProfile);

export default router;
