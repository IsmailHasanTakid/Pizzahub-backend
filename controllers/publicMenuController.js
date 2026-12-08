
import connectDB from "../config/db.js";
import { ObjectId } from "mongodb";

const getPublicMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        // Get query parameters
        const {
            search = "",
            category,
            sort = "newest",
            page = "1",
            limit = "12",
        } = req.query;

        // Pagination
        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));

        // Only show available menu items
        const filter = {
            available: true,
            isAdminHidden: { $ne: true },
        };

        // Category filtering
        if (category && category !== "All") {
            filter.category = category;
        }

        // Search by pizza name
        if (search.trim()) {
            const safeSearch = search.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.name = {
                $regex: safeSearch,
                $options: "i",
            };
        }

        // Sorting options
        const sortOptions = {
            newest: { createdAt: -1 },
            oldest: { createdAt: 1 },
            price_asc: { price: 1 },
            price_desc: { price: -1 },
        };

        const sortBy = sortOptions[sort] || sortOptions.newest;

        const collection = db.collection("menuItems");

        // Total matching items
        const totalItems = await collection.countDocuments(filter);

        // Fetch menu items
        const items = await collection
            .find(filter)
            .project({
                vendorId: 0,
                imagePublicId: 0,
            })
            .sort(sortBy)
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize)
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Menu items retrieved successfully.",
            data: items,
            pagination: {
                totalItems,
                currentPage,
                totalPages: Math.ceil(totalItems / pageSize),
                pageSize,
            },
        });

    } catch (error) {
        console.error("Public Menu Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu items.",
        });
    }
};


const getPublicMenuItemById = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate MongoDB ObjectId
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();

        // Find only an available menu item
        const item = await db.collection("menuItems").findOne(
            {
                _id: new ObjectId(id),
                available: true,
                isAdminHidden: { $ne: true },
            },
            {
                projection: {
                    vendorId: 0,
                    imagePublicId: 0,
                },
            }
        );

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Menu item retrieved successfully.",
            data: item,
        });

    } catch (error) {
        console.error("Public Single Menu Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu item.",
        });
    }
};
const getPublicMenuCategories = async (req, res) => {
    try {
        const db = await connectDB();

        const categories = await db.collection("menuItems").distinct(
            "category",
            {
                available: true,
                isAdminHidden: { $ne: true },
            }
        );

        const sortedCategories = categories
            .filter(category => typeof category === "string" && category.trim())
            .sort((a, b) => a.localeCompare(b));

        return res.status(200).json({
            success: true,
            message: "Menu categories retrieved successfully.",
            data: sortedCategories,
        });

    } catch (error) {
        console.error("Public Menu Categories Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu categories.",
        });
    }
};

export {
    getPublicMenuItems,
    getPublicMenuItemById,
    getPublicMenuCategories,
};
