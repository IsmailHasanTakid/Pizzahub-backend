
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import uploadToCloudinary from "../utils/cloudinaryUpload.js";
import cloudinary from "../config/cloudinary.js";

const getVendorId = (req) => req.user?.sub;

const createMenuItem = async (req, res) => {
    try {
        const vendorId = getVendorId(req);

        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: "Vendor authentication required.",
            });
        }

        const { name, description, category, price, imageUrl } = req.body;

        if (
            typeof name !== "string" ||
            !name.trim() ||
            typeof category !== "string" ||
            !category.trim() ||
            price === undefined ||
            price === ""
        ) {
            return res.status(400).json({
                success: false,
                message: "Name, category and price are required.",
            });
        }

        const numericPrice = Number(price);

        if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid price.",
            });
        }

        if (req.file && imageUrl) {
            return res.status(400).json({
                success: false,
                message: "Provide either an image file or an image URL, not both.",
            });
        }

        let image = {
            imageUrl: "",
            publicId: null,
        };

        if (req.file) {
            image = await uploadToCloudinary(req.file.buffer);
        } else if (imageUrl) {
            try {
                const parsedUrl = new URL(imageUrl);

                if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                    throw new Error("Invalid image URL");
                }

                image.imageUrl = parsedUrl.toString();
            } catch {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a valid image URL.",
                });
            }
        }

        const db = await connectDB();

        const newMenuItem = {
            vendorId,
            name: name.trim(),
            description: description?.trim() || "",
            category,
            price: numericPrice,
            imageUrl: image.imageUrl,
            imagePublicId: image.publicId,
            available: true,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await db.collection("menuItems").insertOne(newMenuItem);

        return res.status(201).json({
            success: true,
            message: "Menu item created successfully.",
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
            sort = "newest",
            page = "1",
            limit = "10",
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 10));

        const filter = { vendorId };

        if (category && category !== "All") {
            filter.category = category;
        }

        if (search.trim()) {
            filter.name = {
                $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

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
        console.error("Get Menu Items Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu items.",
        });
    }
};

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

        const { name, description, category, price, imageUrl, available } = req.body;

        const updates = {};

        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Name must be a valid text value.",
                });
            }

            updates.name = name.trim();
        }

        if (description !== undefined) {
            if (typeof description !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Description must be a valid text value.",
                });
            }

            updates.description = description.trim();
        }

        if (category !== undefined) {
            updates.category = category;
        }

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

        if (available !== undefined) {
            if (available !== true && available !== false && available !== "true" && available !== "false") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid availability value.",
                });
            }

            updates.available = available === true || available === "true";
        }

        if (req.file && imageUrl) {
            return res.status(400).json({
                success: false,
                message: "Provide either an image file or an image URL, not both.",
            });
        }

        let oldPublicId = null;

        if (req.file) {
            const uploadedImage = await uploadToCloudinary(req.file.buffer);

            updates.imageUrl = uploadedImage.imageUrl;
            updates.imagePublicId = uploadedImage.publicId;
            oldPublicId = existingItem.imagePublicId;
        } else if (imageUrl !== undefined) {
            if (typeof imageUrl !== "string") {
                return res.status(400).json({
                    success: false,
                    message: "Invalid image URL.",
                });
            }

            if (imageUrl.trim()) {
                try {
                    const parsedUrl = new URL(imageUrl);

                    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                        throw new Error("Invalid image URL");
                    }

                    updates.imageUrl = parsedUrl.toString();
                    updates.imagePublicId = null;
                    oldPublicId = existingItem.imagePublicId;
                } catch {
                    return res.status(400).json({
                        success: false,
                        message: "Please provide a valid image URL.",
                    });
                }
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid changes provided.",
            });
        }

        updates.updatedAt = new Date();

        await collection.updateOne(
            { _id: new ObjectId(id), vendorId },
            { $set: updates }
        );

        if (oldPublicId) {
            try {
                await cloudinary.uploader.destroy(oldPublicId);
            } catch (error) {
                console.error("Old Cloudinary Image Cleanup Failed:", error);
            }
        }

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

        if (item.imagePublicId) {
            try {
                await cloudinary.uploader.destroy(item.imagePublicId);
            } catch (error) {
                console.error("Cloudinary Image Deletion Failed:", error);
            }
        }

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
