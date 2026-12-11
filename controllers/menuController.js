
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import uploadToImgBB from "../utils/imgbbUpload.js";
import { isPremiumVendor } from "../utils/subscription.js";
const getVendorId = (req) => req.user?.sub;
const ALLOWED_CATEGORIES = [
    "Classic Pizzas",
    "Vegetarian Pizzas",
    "Meat Lovers",
    "Specialty / Gourmet Pizzas",
    "Sides & Appetizers",
    "Beverages & Desserts",
];

// ========================================
// CREATE MENU ITEM
// ========================================


const createMenuItem = async (req, res) => {
    try {
        const vendorId = getVendorId(req);

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        const {
            itemName,
            description,
            category,
            price,
            location,
        } = req.body;

        // Validate required fields
        if (
            typeof itemName !== "string" ||
            !itemName.trim() ||
            typeof description !== "string" ||
            !description.trim() ||
            typeof category !== "string" ||
            !category.trim() ||
            typeof location !== "string" ||
            !location.trim() ||
            price === undefined ||
            price === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "Item name, description, category, price and location are required.",
            });
        }

        // Validate category
        if (!ALLOWED_CATEGORIES.includes(category.trim())) {
            return res.status(400).json({
                success: false,
                message: "Please select a valid category.",
            });
        }

        // Validate price
        const numericPrice = Number(price);

        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid price.",
            });
        }

        // Validate gallery images
        const uploadedFiles = Array.isArray(req.files) ? req.files : [];

        // Read image URLs sent through FormData
        let imageUrls = [];

        try {
            if (req.body.imageUrls) {
                imageUrls = Array.isArray(req.body.imageUrls)
                    ? req.body.imageUrls
                    : JSON.parse(req.body.imageUrls);
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid image URL data.",
            });
        }

        if (
            !Array.isArray(imageUrls) ||
            imageUrls.some((url) => typeof url !== "string" || !url.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide valid image URLs.",
            });
        }

        // Clean and validate URLs
        const cleanImageUrls = imageUrls.map((url) => url.trim());

        const validImageUrls = cleanImageUrls.every((url) => {
            try {
                const parsedUrl = new URL(url);
                return (
                    parsedUrl.protocol === "http:" ||
                    parsedUrl.protocol === "https:"
                );
            } catch {
                return false;
            }
        });

        if (!validImageUrls) {
            return res.status(400).json({
                success: false,
                message: "Each image URL must be a valid HTTP or HTTPS link.",
            });
        }

        // At least one gallery image or URL is required
        if (uploadedFiles.length === 0 && cleanImageUrls.length === 0) {
            return res.status(400).json({
                success: false,
                message: "At least one menu image is required.",
            });
        }

        // Maximum 4 images in total
        if (uploadedFiles.length + cleanImageUrls.length > 4) {
            return res.status(400).json({
                success: false,
                message: "You can add a maximum of 4 images.",
            });
        }

        // Upload gallery images to ImgBB
        const uploadedImageUrls = await Promise.all(
            uploadedFiles.map((file) =>
                uploadToImgBB(file.buffer)
            )
        );

        // Combine uploaded images and externally provided URLs
        const images = [
            ...uploadedImageUrls,
            ...cleanImageUrls,
        ];


        const db = await connectDB();

        const newMenuItem = {
            vendorId,
            itemName: itemName.trim(),
            description: description.trim(),
            category: category.trim(),
            price: numericPrice,
            location: location.trim(),
            images,
            status: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await db.collection("menuItems").insertOne(
            newMenuItem
        );

        return res.status(201).json({
            success: true,
            message: "Menu item submitted for admin approval.",
            data: {
                ...newMenuItem,
                _id: result.insertedId,
            },
        });

    } catch (error) {
        console.error("Create Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create menu item.",
        });
    }
};


// =========================

const getMenuItems = async (req, res) => {
    try {
        const vendorId = getVendorId(req);

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        const db = await connectDB();

        const {
            search = "",
            category,
            status,
            sort = "newest",
            page = "1",
            limit = "10",
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 10));

        // Only retrieve the current vendor's menu items
        const filter = { vendorId };

        // Category filter
        if (category && category !== "All") {
            filter.category = category;
        }

        // Search by item name
        if (typeof search === "string" && search.trim()) {
            filter.itemName = {
                $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

        // Validate status filter
        const allowedStatuses = [
            "pending",
            "approved",
            "rejected",
            "inactive",
        ];

        if (status && status !== "All") {
            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid menu item status.",
                });
            }

            filter.status = status;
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

        const totalItems = await collection.countDocuments(filter);

        const items = await collection
            .find(filter)
            .sort(sortBy)
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize)
            .toArray();
        const statusRows = await collection.aggregate([
            { $match: { vendorId } },
            { $group: { _id: "$status", count: { $sum: 1 } } },
        ]).toArray();

        const statusCounts = Object.fromEntries(
            statusRows.map((row) => [row._id, row.count])
        );

        return res.status(200).json({
            success: true,
            message: "Vendor menu items retrieved successfully.",
            data: items,
            statusCounts,
            pagination: {
                totalItems,
                currentPage,
                totalPages: Math.ceil(totalItems / pageSize),
                pageSize,
            },
        });

    } catch (error) {
        console.error("Get Menu Items Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu items.",
        });
    }
};


// ========================================
// GET SINGLE MENU ITEM
// ========================================

const getSingleMenuItem = async (req, res) => {
    try {
        const vendorId = getVendorId(req);
        const { id } = req.params;

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();

        const item = await db.collection("menuItems").findOne({
            _id: new ObjectId(id),
            vendorId,
        });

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
        console.error("Get Single Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu item.",
        });
    }
};


// ========================================
// UPDATE MENU ITEM
// ========================================

const updateMenuItem = async (req, res) => {
    try {
        const vendorId = getVendorId(req);
        const { id } = req.params;

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("menuItems");

        // Find the vendor's own menu item
        const existingItem = await collection.findOne({
            _id: new ObjectId(id),
            vendorId,
        });

        if (!existingItem) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        const {
            itemName,
            description,
            category,
            price,
            location,
            status,
        } = req.body;

        const updates = {};

        // Update item name
        if (itemName !== undefined) {
            if (typeof itemName !== "string" || !itemName.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Item name must be a valid text value.",
                });
            }

            updates.itemName = itemName.trim();
        }

        // Update description
        if (description !== undefined) {
            if (typeof description !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Description must be a valid text value.",
                });
            }

            updates.description = description.trim();
        }

        // Update category
        if (category !== undefined) {
            if (typeof category !== "string" || !category.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid category.",
                });
            }
            if (!ALLOWED_CATEGORIES.includes(category.trim())) {
                return res.status(400).json({
                    success: false,
                    message: "Please select a valid category.",
                });
            }
            updates.category = category.trim();
        }

        // Update price
        if (price !== undefined) {
            const numericPrice = Number(price);

            if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid price.",
                });
            }

            updates.price = numericPrice;
        }

        // Update location
        if (location !== undefined) {
            if (typeof location !== "string" || !location.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid location.",
                });
            }

            updates.location = location.trim();
        }

        // Vendor availability management
        if (status !== undefined) {
            if (status !== "approved" && status !== "inactive") {
                return res.status(400).json({
                    success: false,
                    message: "Vendors can only manage approved item availability.",
                });
            }

            // Only previously approved items can change availability
            if (
                !["approved", "inactive"].includes(existingItem.status)
            ) {
                return res.status(403).json({
                    success: false,
                    message: "Only approved menu items can change availability.",
                });
            }
            if (
                status === "approved" &&
                existingItem.status === "inactive" &&
                !(await isPremiumVendor(db, vendorId))
            ) {
                const activeCount = await collection.countDocuments({
                    vendorId,
                    status: { $in: ["pending", "approved"] },
                });

                if (activeCount >= 3) {
                    return res.status(403).json({
                        success: false,
                        message: "Free plan allows a maximum of 3 active items. Upgrade to Premium.",
                    });
                }
            }
            updates.status = status;
        }

        // Upload new images to ImgBB
        if (req.files && req.files.length > 0) {
            if (req.files.length > 4) {
                return res.status(400).json({
                    success: false,
                    message: "You can upload a maximum of 4 images.",
                });
            }

            const newImages = await Promise.all(
                req.files.map((file) =>
                    uploadToImgBB(file.buffer)
                )
            );

            // Replace old images with new images
            updates.images = newImages;
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid changes provided.",
            });
        }

        updates.updatedAt = new Date();

        await collection.updateOne(
            {
                _id: new ObjectId(id),
                vendorId,
            },
            {
                $set: updates,
            }
        );

        const updatedItem = await collection.findOne({
            _id: new ObjectId(id),
            vendorId,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item updated successfully.",
            data: updatedItem,
        });

    } catch (error) {
        console.error("Update Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update menu item.",
        });
    }
};


// ========================================
// DELETE MENU ITEM
// ========================================

const deleteMenuItem = async (req, res) => {
    try {
        const vendorId = getVendorId(req);
        const { id } = req.params;

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("menuItems");

        const item = await collection.findOne({
            _id: new ObjectId(id),
            vendorId,
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        // Prevent vendor from deleting admin-restricted items
        if (item.isAdminHidden === true) {
            return res.status(403).json({
                success: false,
                message: "This menu item is restricted by admin and cannot be deleted.",
            });
        }

        await collection.deleteOne({
            _id: new ObjectId(id),
            vendorId,
        });

        // ImgBB images are not deleted here.
        // The stored image URLs will no longer be referenced by this menu item.

        return res.status(200).json({
            success: true,
            message: "Menu item deleted successfully.",
        });

    } catch (error) {
        console.error("Delete Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete menu item.",
        });
    }
};


export {
    createMenuItem,
    getMenuItems,
    getSingleMenuItem,
    updateMenuItem,
    deleteMenuItem,
};
