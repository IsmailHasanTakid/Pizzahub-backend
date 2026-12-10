
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";

const getCustomerId = (req) => req.user?.sub;

// ========================================
// GET CUSTOMER FAVORITES
// ========================================

const getMyFavorites = async (req, res) => {
    try {
        const customerId = getCustomerId(req);

        if (!customerId) {
            return res.status(401).json({
                success: false,
                message: "Customer authentication required.",
            });
        }

        const db = await connectDB();

        const favorites = await db.collection("favorites")
            .aggregate([
                {
                    $match: { customerId },
                },
                {
                    $lookup: {
                        from: "menuItems",
                        localField: "menuItemId",
                        foreignField: "_id",
                        as: "menuItem",
                    },
                },
                {
                    $unwind: {
                        path: "$menuItem",
                        preserveNullAndEmptyArrays: false,
                    },
                },
                {
                    $sort: { createdAt: -1 },
                },
                {
                    $project: {
                        _id: 1,
                        menuItemId: 1,
                        createdAt: 1,
                        menuItem: 1,
                    },
                },
            ])
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Favorites retrieved successfully.",
            data: favorites,
        });

    } catch (error) {
        console.error("Get Favorites Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve favorites.",
        });
    }
};


// ========================================
// ADD FAVORITE
// ========================================

const addFavorite = async (req, res) => {
    try {
        const customerId = getCustomerId(req);
        const { menuItemId } = req.params;

        if (!customerId) {
            return res.status(401).json({
                success: false,
                message: "Customer authentication required.",
            });
        }

        if (!ObjectId.isValid(menuItemId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();

        const menuItem = await db.collection("menuItems").findOne({
            _id: new ObjectId(menuItemId),
            status: "approved",
            isAdminHidden: { $ne: true },
        });

        if (!menuItem) {
            return res.status(404).json({
                success: false,
                message: "Menu item is unavailable.",
            });
        }

        const favoritesCollection = db.collection("favorites");

        const existingFavorite = await favoritesCollection.findOne({
            customerId,
            menuItemId: new ObjectId(menuItemId),
        });

        if (existingFavorite) {
            return res.status(409).json({
                success: false,
                message: "This item is already in your favorites.",
            });
        }

        const favorite = {
            customerId,
            menuItemId: new ObjectId(menuItemId),
            createdAt: new Date(),
        };

        const result = await favoritesCollection.insertOne(favorite);

        return res.status(201).json({
            success: true,
            message: "Added to favorites successfully.",
            data: {
                _id: result.insertedId,
                ...favorite,
            },
        });

    } catch (error) {
        console.error("Add Favorite Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "This item is already in your favorites.",
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to add favorite.",
        });
    }
};


// ========================================
// REMOVE FAVORITE
// ========================================

const removeFavorite = async (req, res) => {
    try {
        const customerId = getCustomerId(req);
        const { menuItemId } = req.params;

        if (!customerId) {
            return res.status(401).json({
                success: false,
                message: "Customer authentication required.",
            });
        }

        if (!ObjectId.isValid(menuItemId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();

        const result = await db.collection("favorites").deleteOne({
            customerId,
            menuItemId: new ObjectId(menuItemId),
        });

        if (result.deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Favorite item not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Removed from favorites successfully.",
        });

    } catch (error) {
        console.error("Remove Favorite Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to remove favorite.",
        });
    }
};


export {
    getMyFavorites,
    addFavorite,
    removeFavorite,
};
