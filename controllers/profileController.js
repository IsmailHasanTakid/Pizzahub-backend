
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import uploadToImgBB from "../utils/imgbbUpload.js";
// Get logged-in user's profile
export const getMyProfile = async (req, res, next) => {
    try {
        const db = await connectDB();

        if (!ObjectId.isValid(req.user.sub)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const user = await db.collection("user").findOne(
            { _id: new ObjectId(req.user.sub) },
            {
                projection: {
                    name: 1,
                    email: 1,
                    image: 1,
                    role: 1,
                    businessName: 1,
                    subscriptionPlan: 1,
                    subscriptionExpiresAt: 1,
                },
            }
        );

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        res.status(200).json({
            success: true,
            data: user,
        });
    } catch (error) {
        next(error);
    }
};


// Update logged-in user's profile
export const updateMyProfile = async (req, res, next) => {
    try {
        const { name, businessName, image } = req.body;

        if (!ObjectId.isValid(req.user.sub)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const updateFields = {
            updatedAt: new Date(),
        };

        if (name !== undefined) {
            if (
                typeof name !== "string" ||
                name.trim().length < 2 ||
                name.trim().length > 60
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Name must be between 2 and 60 characters.",
                });
            }
            updateFields.name = name.trim();
        }

        if (businessName !== undefined) {
            if (req.user.role !== "vendor") {
                return res.status(403).json({
                    success: false,
                    message: "Only vendors can update business name.",
                });
            }

            if (typeof businessName !== "string" || !businessName.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Business name cannot be empty.",
                });
            }

            updateFields.businessName = businessName.trim();
        }

        if (image !== undefined) {
            if (image !== null && typeof image !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid profile image.",
                });
            }

            if (image) {
                let parsed;
                try {
                    parsed = new URL(image);
                } catch {
                    return res.status(400).json({
                        success: false,
                        message: "Please provide a valid image URL.",
                    });
                }

                if (!["http:", "https:"].includes(parsed.protocol)) {
                    return res.status(400).json({
                        success: false,
                        message: "Image URL must start with http or https.",
                    });
                }
            }

            updateFields.image = image || null;
        }

        if (Object.keys(updateFields).length === 1) {
            return res.status(400).json({
                success: false,
                message: "No profile information provided.",
            });
        }

        const db = await connectDB();

        const result = await db.collection("user").updateOne(
            { _id: new ObjectId(req.user.sub) },
            { $set: updateFields }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        const updatedUser = await db.collection("user").findOne(
            { _id: new ObjectId(req.user.sub) },
            {
                projection: {
                    name: 1,
                    email: 1,
                    image: 1,
                    role: 1,
                    businessName: 1,
                    subscriptionPlan: 1,
                    subscriptionExpiresAt: 1,
                },
            }
        );

        res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            data: updatedUser,
        });
    } catch (error) {
        next(error);
    }
};

// Upload logged-in user's profile image
export const updateMyProfileImage = async (req, res, next) => {
    try {
        if (!ObjectId.isValid(req.user.sub)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please select an image.",
            });
        }

        const imageUrl = await uploadToImgBB(req.file.buffer);

        const db = await connectDB();

        const result = await db.collection("user").updateOne(
            { _id: new ObjectId(req.user.sub) },
            {
                $set: {
                    image: imageUrl,
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Profile image updated successfully.",
            data: {
                image: imageUrl,
            },
        });
    } catch (error) {
        next(error);
    }
};