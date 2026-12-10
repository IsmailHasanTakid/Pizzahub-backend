import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import { getRatingsMap } from "../utils/ratings.js";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const DEFAULT_VENDOR = {
    name: "PizzaHub Vendor",
    businessName: "",
    image: "",
    isPremium: false,
};

const DEFAULT_RATING = { average: 0, count: 0 };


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
            conditions.push({ _id: new ObjectId(id) });
        }

        return conditions;
    });

    const vendors = await db.collection("user")
        .find({ $or: idConditions })
        .project({
            name: 1,
            image: 1,
            businessName: 1,
            subscriptionPlan: 1,
            subscriptionExpiresAt: 1,
        })
        .toArray();

    const vendorMap = new Map();

    vendors.forEach((vendor) => {
        vendorMap.set(String(vendor._id), {
            name: vendor.name || "PizzaHub Vendor",
            businessName: vendor.businessName || "",
            image: vendor.image || "",
            isPremium:
                vendor.subscriptionPlan === "premium" &&
                Boolean(vendor.subscriptionExpiresAt) &&
                new Date(vendor.subscriptionExpiresAt) > new Date(),
        });
    });

    return vendorMap;
};


// ========================================
// ATTACH VENDOR AND RATING TO ITEMS
// ========================================


const formatPublicItems = async (db, items) => {
    const [vendorMap, ratingsMap] = await Promise.all([
        getVendorInformation(db, items.map((item) => item.vendorId)),
        getRatingsMap(db, items.map((item) => item._id)),
    ]);

    return items.map((item) => ({
        ...item,
        vendorId: String(item.vendorId),
        vendor: vendorMap.get(String(item.vendorId)) || DEFAULT_VENDOR,
        rating: ratingsMap.get(String(item._id)) || DEFAULT_RATING,
    }));
};



// ========================================
// GET PUBLIC MENU ITEMS
// ========================================

const getPublicMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        const { category, location } = req.query;

        // Reject non-string values (blocks ?category[$ne]=x style injection)
        if (
            (category !== undefined && typeof category !== "string") ||
            (location !== undefined && typeof location !== "string") ||
            (req.query.search !== undefined && typeof req.query.search !== "string") ||
            (req.query.sort !== undefined && typeof req.query.sort !== "string")
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid filter parameters.",
            });
        }

        const search = (req.query.search || "").trim();
        const sort = req.query.sort || "newest";

        if (search.length > 100 || (location || "").length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search query is too long.",
            });
        }

        // Pagination
        const currentPage = Math.max(1, Number(req.query.page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(req.query.limit) || 12));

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
        if (location && location.trim() && location !== "All") {
            filter.location = {
                $regex: escapeRegex(location.trim()),
                $options: "i",
            };
        }

        // Search by item name
        if (search) {
            filter.itemName = {
                $regex: escapeRegex(search),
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

        const [totalItems, items] = await Promise.all([
            collection.countDocuments(filter),
            collection
                .find(filter)
                .sort(sortBy)
                .skip((currentPage - 1) * pageSize)
                .limit(pageSize)
                .toArray(),
        ]);

        const menuItems = await formatPublicItems(db, items);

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

        const [menuItem] = await formatPublicItems(db, [item]);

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


// ========================================
// GET FEATURED MENU ITEMS (Home page)
// ========================================

const getFeaturedMenuItems = async (req, res) => {
    try {
        const db = await connectDB();
        const collection = db.collection("menuItems");
        const LIMIT = 6;

        const premiumUsers = await db.collection("user")
            .find({
                role: "vendor",
                subscriptionPlan: "premium",
                subscriptionExpiresAt: { $gt: new Date() },
            })
            .project({ _id: 1 })
            .toArray();

        const premiumIds = premiumUsers.map((u) => String(u._id));
        const baseFilter = { status: "approved", isAdminHidden: { $ne: true } };

        // Premium vendors' items first
        let items = await collection
            .find({ ...baseFilter, vendorId: { $in: premiumIds } })
            .sort({ createdAt: -1 })
            .limit(LIMIT)
            .toArray();

        // Fill the rest with the latest approved items
        if (items.length < LIMIT) {
            const others = await collection
                .find({ ...baseFilter, _id: { $nin: items.map((i) => i._id) } })
                .sort({ createdAt: -1 })
                .limit(LIMIT - items.length)
                .toArray();

            items = [...items, ...others];
        }

        const data = await formatPublicItems(db, items);

        return res.status(200).json({
            success: true,
            message: "Featured menu items retrieved successfully.",
            data,
        });

    } catch (error) {
        console.error("Featured Menu Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve featured menu items.",
        });
    }
};


export {
    getVendorInformation,
    getPublicMenuItems,
    getPublicMenuItemById,
    getPublicMenuCategories,
    getFeaturedMenuItems,
};