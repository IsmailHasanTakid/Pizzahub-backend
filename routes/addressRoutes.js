
import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import {
    createAddress,
    getMyAddresses,
    updateAddress,
    deleteAddress,
    setDefaultAddress,
} from "../controllers/addressController.js";

const router = express.Router();

// All address routes require customer authentication
router.use(verifyToken);
router.use(verifyRole("customer"));

// Address CRUD
router.post("/", createAddress);
router.get("/my", getMyAddresses);
router.patch("/:id", updateAddress);
router.delete("/:id", deleteAddress);

// Set default address
router.patch("/:id/default", setDefaultAddress);

export default router;
