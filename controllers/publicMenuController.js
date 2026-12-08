
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";


// ========================================
// GET VENDOR INFORMATION
// ========================================

const getVendorInformation = async (db, vendorIds) => {
    if (vendorIds.length === 0) {
        return new Map();
    }

    // Support both string and ObjectId user IDs
    const uniqueIds = [...new Set(vendorIds)];

    const idConditions = uniqueIds.flatMap((id) => {
        const conditions = [{ _id: id }];

        if (ObjectId.isValid(id)) {
            conditions.push({
                _id: new ObjectId(id),
            });
        }

        return conditions;
    });

    const vendors = await db.collection("user")
        .find({
            $or: idConditions,
        })
        .project({
            name: 1,
            image: 1,
            businessName: 1,
        })
        .toArray();

    const vendorMap = new Map();

    vendors.forEach((vendor) => {
        vendorMap.set(String(vendor._id), {
            name: vendor.name || "PizzaHub Vendor",
            businessName: vendor.businessName || "",
            image: vendor.image || "",
        });
    });

    return vendorMap;
};


// ========================================
// GET PUBLIC MENU ITEMS
// ========================================

const getPublicMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        const {
            search = "",
            category,
            location,
            sort = "newest",
            page = "1",
            limit = "12",
        } = req.query;

        // Pagination
        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));

        // Only show approved and non-hidden items
        const filter = {
            status: "approved",
            isAdminHidden: { $ne: true },
        };

        // Category filter
        if (category && category !== "All") {
            filter.category = category;
        }

        // Location filter
        if (location && location !== "All") {
            filter.location = {
                $regex: location.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

        // Search by item name
        if (typeof search === "string" && search.trim()) {
            const safeSearch = search.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.itemName = {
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
            .sort(sortBy)
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize)
            .toArray();

        // Get vendor information
        const vendorIds = items.map((item) => item.vendorId);

        const vendorMap = await getVendorInformation(db, vendorIds);

        // Attach vendor information
        const menuItems = items.map((item) => {
            const { vendorId, ...publicItem } = item;

            return {
                ...publicItem,
                vendor: vendorMap.get(String(vendorId)) || {
                    name: "PizzaHub Vendor",
                    businessName: "",
                    image: "",
                },
            };
        });

        return res.status(200).json({
            success: true,
            message: "Menu items retrieved successfully.",
            data: menuItems,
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


// ========================================
// GET PUBLIC MENU ITEM BY ID
// ========================================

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

        // Find only approved and non-hidden items
        const item = await db.collection("menuItems").findOne({
            _id: new ObjectId(id),
            status: "approved",
            isAdminHidden: { $ne: true },
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        // Get vendor information
        const vendorMap = await getVendorInformation(
            db,
            [item.vendorId]
        );

        const { vendorId, ...publicItem } = item;

        const menuItem = {
            ...publicItem,
            vendor: vendorMap.get(String(vendorId)) || {
                name: "PizzaHub Vendor",
                businessName: "",
                image: "",
            },
        };

        return res.status(200).json({
            success: true,
            message: "Menu item retrieved successfully.",
            data: menuItem,
        });

    } catch (error) {
        console.error("Public Single Menu Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu item.",
        });
    }
};


// ========================================
// GET PUBLIC MENU CATEGORIES
// ========================================

const getPublicMenuCategories = async (req, res) => {
    try {
        const db = await connectDB();

        const categories = await db.collection("menuItems").distinct(
            "category",
            {
                status: "approved",
                isAdminHidden: { $ne: true },
            }
        );

        const sortedCategories = categories
            .filter(
                (category) =>
                    typeof category === "string" && category.trim()
            )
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
