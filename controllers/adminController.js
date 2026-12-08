
import connectDB from "../config/db.js";
import { ObjectId } from "mongodb";

// Escape special regex characters
const escapeRegex = (value) => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// Get all users (Admin only)
export const getAllUsers = async (req, res) => {
    try {
        const db = await connectDB();

        // Pagination
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;

        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        const skip = (page - 1) * limit;

        // Search and role filters
        const search = (req.query.search || "").trim();
        const role = req.query.role;

        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search query is too long.",
            });
        }

        if (
            role &&
            !["customer", "vendor", "admin"].includes(role)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid user role.",
            });
        }

        const filter = {};

        if (role) {
            filter.role = role;
        }

        if (search) {
            const searchRegex = new RegExp(
                escapeRegex(search),
                "i"
            );

            filter.$or = [
                { name: searchRegex },
                { email: searchRegex },
                { businessName: searchRegex },
            ];
        }

        // Fetch users safely
        const users = await db.collection("user")
            .find(filter, {
                projection: {
                    name: 1,
                    email: 1,
                    role: 1,
                    isBlocked: 1,
                    subscriptionPlan: 1,
                    businessName: 1,
                    image: 1,
                    createdAt: 1,
                },
            })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        // Total matching users
        const totalUsers = await db.collection("user")
            .countDocuments(filter);

        return res.status(200).json({
            success: true,
            message: "Users fetched successfully.",
            data: users,
            pagination: {
                totalUsers,
                currentPage: page,
                totalPages: Math.ceil(totalUsers / limit),
                limit,
            },
        });

    } catch (error) {
        console.error("Get All Users Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch users.",
        });
    }
};
// Block a user (Admin only)

export const blockUser = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate user ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const db = await connectDB();
        const userId = new ObjectId(id);

        // Find target user
        const user = await db.collection("user").findOne({
            _id: userId,
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        // Prevent blocking another admin
        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin accounts cannot be blocked.",
            });
        }

        // Check if already blocked
        if (user.isBlocked === true) {
            return res.status(400).json({
                success: false,
                message: "User is already blocked.",
            });
        }

        const now = new Date();

        // Block user
        const result = await db.collection("user").updateOne(
            {
                _id: userId,
                role: { $in: ["customer", "vendor"] },
                isBlocked: { $ne: true },
            },
            {
                $set: {
                    isBlocked: true,
                    updatedAt: now,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "User status changed. Please refresh and try again.",
            });
        }

        // Save admin activity log
        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "USER_BLOCKED",
            targetId: userId,
            targetType: "user",
            description: `Admin blocked ${user.email}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "User blocked successfully.",
        });

    } catch (error) {
        console.error("Block User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to block user.",
        });
    }
};


// Unblock a user (Admin only)

export const unblockUser = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate user ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const db = await connectDB();
        const userId = new ObjectId(id);

        // Find target user
        const user = await db.collection("user").findOne({
            _id: userId,
        });

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        // Prevent modifying admin accounts
        if (user.role === "admin") {
            return res.status(403).json({
                success: false,
                message: "Admin accounts cannot be modified.",
            });
        }

        // Check if already active
        if (user.isBlocked !== true) {
            return res.status(400).json({
                success: false,
                message: "User is not blocked.",
            });
        }

        const now = new Date();

        // Unblock user
        const result = await db.collection("user").updateOne(
            {
                _id: userId,
                role: { $in: ["customer", "vendor"] },
                isBlocked: true,
            },
            {
                $set: {
                    isBlocked: false,
                    updatedAt: now,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "User status changed. Please refresh and try again.",
            });
        }

        // Save admin activity log
        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "USER_UNBLOCKED",
            targetId: userId,
            targetType: "user",
            description: `Admin unblocked ${user.email}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "User unblocked successfully.",
        });

    } catch (error) {
        console.error("Unblock User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to unblock user.",
        });
    }
};




// Get single user (Admin only)

export const getSingleUser = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate user ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const db = await connectDB();
        const userId = new ObjectId(id);

        // Find user by ID
        const user = await db.collection("user").findOne(
            {
                _id: userId,
            },
            {
                projection: {
                    name: 1,
                    email: 1,
                    role: 1,
                    isBlocked: 1,
                    businessName: 1,
                    subscriptionPlan: 1,
                    subscriptionExpiresAt: 1,
                    image: 1,
                    emailVerified: 1,
                    createdAt: 1,
                    updatedAt: 1,
                },
            }
        );

        // Check user existence
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found.",
            });
        }

        // Get user activity statistics
        const [totalOrders, totalMenuItems] = await Promise.all([
            db.collection("orders").countDocuments({
                customerId: id,
            }),

            db.collection("menuItems").countDocuments({
                vendorId: id,
            }),
        ]);

        return res.status(200).json({
            success: true,
            message: "User details fetched successfully.",
            data: {
                ...user,
                activity: {
                    totalOrders,
                    totalMenuItems,
                },
            },
        });

    } catch (error) {
        console.error("Get Single User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch user details.",
        });
    }
};


// Get Admin Dashboard Statistics

export const getAdminStats = async (req, res) => {
    try {
        const db = await connectDB();

        const usersCollection = db.collection("user");
        const ordersCollection = db.collection("orders");
        const menuCollection = db.collection("menuItems");

        // User statistics
        const [
            totalUsers,
            totalCustomers,
            totalVendors,
            totalAdmins,
            totalBlockedUsers,
            totalActiveUsers,
        ] = await Promise.all([
            usersCollection.countDocuments(),

            usersCollection.countDocuments({
                role: "customer",
            }),

            usersCollection.countDocuments({
                role: "vendor",
            }),

            usersCollection.countDocuments({
                role: "admin",
            }),

            usersCollection.countDocuments({
                isBlocked: true,
            }),

            usersCollection.countDocuments({
                isBlocked: { $ne: true },
            }),
        ]);

        // Order statistics
        const totalOrders = await ordersCollection.countDocuments();

        // Menu statistics
        const totalMenuItems = await menuCollection.countDocuments();

        return res.status(200).json({
            success: true,
            message: "Admin statistics fetched successfully.",
            data: {
                users: {
                    total: totalUsers,
                    customers: totalCustomers,
                    vendors: totalVendors,
                    admins: totalAdmins,
                    blocked: totalBlockedUsers,
                    active: totalActiveUsers,
                },
                orders: {
                    total: totalOrders,
                },
                menuItems: {
                    total: totalMenuItems,
                },
            },
        });

    } catch (error) {
        console.error("Get Admin Stats Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin statistics.",
        });
    }
};



// Get All Orders with Pagination, Status Filter and Search (Admin Only)
export const getAllOrders = async (req, res) => {
    try {
        const db = await connectDB();

        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;
        const status = req.query.status;
        const search = (req.query.search || "").trim();

        // Validate pagination
        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        // Validate search
        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search query is too long.",
            });
        }

        // Validate order status
        const allowedStatuses = [
            "pending",
            "confirmed",
            "preparing",
            "out_for_delivery",
            "delivered",
            "cancelled",
        ];

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status.",
            });
        }

        const skip = (page - 1) * limit;

        // Create filter
        const filter = {};

        if (status) {
            filter.status = status;
        }

        // Search by Customer ID or Vendor ID
        if (search) {
            filter.$or = [
                { customerId: search },
                { vendorId: search },
            ];
        }

        // Fetch orders
        const orders = await db.collection("orders")
            .find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        // Count filtered orders
        const totalOrders = await db.collection("orders")
            .countDocuments(filter);

        return res.status(200).json({
            success: true,
            message: "Orders fetched successfully.",
            data: orders,
            pagination: {
                totalOrders,
                currentPage: page,
                totalPages: Math.ceil(totalOrders / limit),
                limit,
            },
        });

    } catch (error) {
        console.error("Get All Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch orders.",
        });
    }
};


// Get Single Order Details (Admin Only)

export const getSingleOrder = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate Order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        const db = await connectDB();

        // Find order
        const order = await db.collection("orders").findOne({
            _id: new ObjectId(id),
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Fetch customer and vendor information
        const [customer, vendor] = await Promise.all([
            db.collection("users").findOne(
                { _id: order.customerId },
                {
                    projection: {
                        name: 1,
                        email: 1,
                    },
                }
            ),

            db.collection("users").findOne(
                { _id: order.vendorId },
                {
                    projection: {
                        name: 1,
                        email: 1,
                    },
                }
            ),
        ]);

        return res.status(200).json({
            success: true,
            message: "Order details fetched successfully.",
            data: {
                ...order,
                customer: customer || null,
                vendor: vendor || null,
            },
        });

    } catch (error) {
        console.error("Get Single Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order details.",
        });
    }
};



// Get Admin Order Statistics
export const getOrderStats = async (req, res) => {
    try {
        const db = await connectDB();

        const ordersCollection = db.collection("orders");

        const [
            totalOrders,
            pendingOrders,
            confirmedOrders,
            preparingOrders,
            outForDeliveryOrders,
            deliveredOrders,
            cancelledOrders,
        ] = await Promise.all([
            ordersCollection.countDocuments(),

            ordersCollection.countDocuments({
                status: "pending",
            }),

            ordersCollection.countDocuments({
                status: "confirmed",
            }),

            ordersCollection.countDocuments({
                status: "preparing",
            }),

            ordersCollection.countDocuments({
                status: "out_for_delivery",
            }),

            ordersCollection.countDocuments({
                status: "delivered",
            }),

            ordersCollection.countDocuments({
                status: "cancelled",
            }),
        ]);

        return res.status(200).json({
            success: true,
            message: "Order statistics fetched successfully.",
            data: {
                total: totalOrders,
                pending: pendingOrders,
                confirmed: confirmedOrders,
                preparing: preparingOrders,
                outForDelivery: outForDeliveryOrders,
                delivered: deliveredOrders,
                cancelled: cancelledOrders,
            },
        });

    } catch (error) {
        console.error("Get Order Stats Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order statistics.",
        });
    }
};

// Get All Menu Items with Pagination, Search, Vendor and Visibility Filter
export const getAllMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;
        const search = (req.query.search || "").trim();
        const vendorId = req.query.vendorId;
        const visibility = req.query.visibility;

        // Validate pagination
        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        // Validate search
        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search query is too long.",
            });
        }

        // Validate visibility filter
        if (
            visibility &&
            !["visible", "hidden"].includes(visibility)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu visibility filter.",
            });
        }

        const filter = {};

        // Search by menu item name
        if (search) {
            filter.name = {
                $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

        // Filter by vendor
        if (vendorId) {
            filter.vendorId = vendorId;
        }

        // Filter by admin visibility
        if (visibility === "hidden") {
            filter.isAdminHidden = true;
        } else if (visibility === "visible") {
            filter.isAdminHidden = { $ne: true };
        }

        const skip = (page - 1) * limit;

        const collection = db.collection("menuItems");

        const menuItems = await collection
            .find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        const totalMenuItems = await collection.countDocuments(filter);

        return res.status(200).json({
            success: true,
            message: "Menu items fetched successfully.",
            data: menuItems,
            pagination: {
                totalMenuItems,
                currentPage: page,
                totalPages: Math.ceil(totalMenuItems / limit),
                limit,
            },
        });

    } catch (error) {
        console.error("Get All Menu Items Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch menu items.",
        });
    }
};

// Get Single Menu Item (Admin Only)
export const getSingleMenuItem = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate Menu Item ID
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();

        // Find menu item
        const menuItem = await db.collection("menuItems").findOne({
            _id: new ObjectId(id),
        });

        if (!menuItem) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Menu item fetched successfully.",
            data: menuItem,
        });

    } catch (error) {
        console.error("Get Single Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch menu item.",
        });
    }
};
// Hide Menu Item (Admin Only)

export const hideMenuItem = async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("menuItems");
        const menuItemId = new ObjectId(id);

        // Find menu item
        const item = await collection.findOne({
            _id: menuItemId,
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        // Check if already hidden
        if (item.isAdminHidden === true) {
            return res.status(400).json({
                success: false,
                message: "Menu item is already hidden.",
            });
        }

        const now = new Date();

        // Hide menu item
        const result = await collection.updateOne(
            {
                _id: menuItemId,
                isAdminHidden: { $ne: true },
            },
            {
                $set: {
                    isAdminHidden: true,
                    adminHiddenAt: now,
                    adminHiddenBy: req.user.sub,
                    updatedAt: now,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "Menu item status changed. Please refresh and try again.",
            });
        }

        // Save admin activity log
        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_HIDDEN",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin hidden menu item: ${item.name}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item hidden successfully.",
        });

    } catch (error) {
        console.error("Hide Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to hide menu item.",
        });
    }
};

// Restore Menu Item (Admin Only)

export const restoreMenuItem = async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("menuItems");
        const menuItemId = new ObjectId(id);

        // Find menu item
        const item = await collection.findOne({
            _id: menuItemId,
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        // Check if already visible
        if (item.isAdminHidden !== true) {
            return res.status(400).json({
                success: false,
                message: "Menu item is already visible.",
            });
        }

        const now = new Date();

        // Restore menu item
        const result = await collection.updateOne(
            {
                _id: menuItemId,
                isAdminHidden: true,
            },
            {
                $set: {
                    isAdminHidden: false,
                    adminHiddenAt: null,
                    adminHiddenBy: null,
                    updatedAt: now,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "Menu item status changed. Please refresh and try again.",
            });
        }

        // Save admin activity log
        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_RESTORED",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin restored menu item: ${item.name}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item restored successfully.",
        });

    } catch (error) {
        console.error("Restore Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to restore menu item.",
        });
    }
};


// Get Admin Menu Statistics
export const getMenuStats = async (req, res) => {
    try {
        const db = await connectDB();
        const collection = db.collection("menuItems");

        const [
            totalItems,
            availableItems,
            unavailableItems,
            hiddenItems,
        ] = await Promise.all([
            collection.countDocuments(),

            collection.countDocuments({
                available: true,
                isAdminHidden: { $ne: true },
            }),

            collection.countDocuments({
                available: false,
                isAdminHidden: { $ne: true },
            }),

            collection.countDocuments({
                isAdminHidden: true,
            }),
        ]);

        return res.status(200).json({
            success: true,
            message: "Menu statistics fetched successfully.",
            data: {
                totalItems,
                availableItems,
                unavailableItems,
                hiddenItems,
            },
        });

    } catch (error) {
        console.error("Get Menu Stats Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch menu statistics.",
        });
    }
};


export const getOrderStatusHistory = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        const db = await connectDB();

        // Find order
        const order = await db.collection("orders").findOne(
            { _id: new ObjectId(id) },
            {
                projection: {
                    _id: 1,
                    status: 1,
                    statusHistory: 1,
                },
            }
        );

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Order status history fetched successfully.",
            data: {
                orderId: order._id,
                currentStatus: order.status,
                statusHistory: order.statusHistory || [],
            },
        });

    } catch (error) {
        console.error("Get Order Status History Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order status history.",
        });
    }
};

export const getRecentOrders = async (req, res) => {
    try {
        const db = await connectDB();

        const limit = 5;

        const orders = await db.collection("orders")
            .find({})
            .sort({ createdAt: -1 })
            .limit(limit)
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Recent orders fetched successfully.",
            data: orders,
        });

    } catch (error) {
        console.error("Get Recent Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch recent orders.",
        });
    }
};

export const getRecentUsers = async (req, res) => {
    try {
        const db = await connectDB();

        const users = await db.collection("user")
            .find(
                {},
                {
                    projection: {
                        name: 1,
                        email: 1,
                        role: 1,
                        isBlocked: 1,
                        image: 1,
                        createdAt: 1,
                    },
                }
            )
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Recent users fetched successfully.",
            data: users,
        });

    } catch (error) {
        console.error("Get Recent Users Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch recent users.",
        });
    }
};

export const getAdminActivityLogs = async (req, res) => {
    try {
        const db = await connectDB();
        const collection = db.collection("adminLogs");

        // Pagination
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;

        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        const skip = (page - 1) * limit;

        // Build filter
        const filter = {};

        const allowedActions = [
            "USER_BLOCKED",
            "USER_UNBLOCKED",
            "MENU_HIDDEN",
            "MENU_RESTORED",
            "ORDER_STATUS_UPDATED",
        ];

        const { action, adminId } = req.query;

        if (action) {
            if (!allowedActions.includes(action)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid activity action.",
                });
            }

            filter.action = action;
        }

        if (adminId) {
            if (typeof adminId !== "string" || !adminId.trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid admin ID.",
                });
            }

            filter.adminId = adminId.trim();
        }

        // Fetch logs and total count
        const [logs, totalLogs] = await Promise.all([
            collection
                .find(filter)
                .sort({
                    createdAt: -1,
                    _id: -1,
                })
                .skip(skip)
                .limit(limit)
                .toArray(),

            collection.countDocuments(filter),
        ]);

        return res.status(200).json({
            success: true,
            message: "Admin activity logs fetched successfully.",
            data: logs,
            pagination: {
                totalLogs,
                currentPage: page,
                limit,
                totalPages: Math.ceil(totalLogs / limit),
            },
        });

    } catch (error) {
        console.error("Get Admin Activity Logs Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin activity logs.",
        });
    }
};
