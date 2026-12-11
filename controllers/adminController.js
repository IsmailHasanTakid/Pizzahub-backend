
import connectDB from "../config/db.js";
import { ObjectId } from "mongodb";

import { getUsersMap } from "../utils/userLookup.js";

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
        const transactionsCollection = db.collection("transactions");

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
        const [
            totalMenuItems,
            pendingMenuItems,
            approvedMenuItems,
            rejectedMenuItems,
            inactiveMenuItems,
        ] = await Promise.all([
            menuCollection.countDocuments(),

            menuCollection.countDocuments({
                status: "pending",
            }),

            menuCollection.countDocuments({
                status: "approved",
            }),

            menuCollection.countDocuments({
                status: "rejected",
            }),

            menuCollection.countDocuments({
                status: "inactive",
            }),
        ]);

        // Transaction statistics
        const totalTransactions =
            await transactionsCollection.countDocuments();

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
                    pending: pendingMenuItems,
                    approved: approvedMenuItems,
                    rejected: rejectedMenuItems,
                    inactive: inactiveMenuItems,
                },
                transactions: {
                    total: totalTransactions,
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

        // Allowed order statuses
        const allowedStatuses = [
            "pending",
            "accepted",
            "rejected",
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

        // Helper function to find users
        const findUser = async (userId) => {
            if (!userId) return null;

            const conditions = [
                { _id: userId },
            ];

            if (ObjectId.isValid(userId)) {
                conditions.push({
                    _id: new ObjectId(userId),
                });
            }

            return await db.collection("user").findOne(
                { $or: conditions },
                {
                    projection: {
                        name: 1,
                        email: 1,
                        image: 1,
                        businessName: 1,
                    },
                }
            );
        };

        // Fetch customer and vendor information
        const [customer, vendor] = await Promise.all([
            findUser(order.customerId),
            findUser(order.vendorId),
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
            acceptedOrders,
            rejectedOrders,
            cancelledOrders,
        ] = await Promise.all([
            ordersCollection.countDocuments(),

            ordersCollection.countDocuments({
                status: "pending",
            }),

            ordersCollection.countDocuments({
                status: "accepted",
            }),

            ordersCollection.countDocuments({
                status: "rejected",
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
                accepted: acceptedOrders,
                rejected: rejectedOrders,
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

// Get All Menu Items with Pagination, Search, Vendor and Status Filter
export const getAllMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;
        const search = typeof req.query.search === "string"
            ? req.query.search.trim()
            : "";
        const vendorId = req.query.vendorId;
        const status = req.query.status;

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

        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search query is too long.",
            });
        }

        const allowedStatuses = [
            "pending",
            "approved",
            "rejected",
            "inactive",
        ];

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item status.",
            });
        }

        const filter = {};

        // Search by item name
        if (search) {
            filter.itemName = {
                $regex: escapeRegex(search),
                $options: "i",
            };
        }

        // Filter by vendor
        if (vendorId) {
            filter.vendorId = vendorId;
        }

        // Filter by approval/publication status
        if (status) {
            filter.status = status;
        }

        const collection = db.collection("menuItems");
        const skip = (page - 1) * limit;

        const [menuItems, totalMenuItems] = await Promise.all([
            collection
                .find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray(),

            collection.countDocuments(filter),
        ]);
        const vendorMap = await getUsersMap(
            db,
            menuItems.map((item) => item.vendorId),
            { name: 1, email: 1, image: 1, businessName: 1 }
        );

        const data = menuItems.map((item) => ({
            ...item,
            vendor: vendorMap.get(String(item.vendorId)) || null,
        }));

        return res.status(200).json({
            success: true,
            message: "Menu items fetched successfully.",
            data,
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

// Get Admin Menu Statistics
export const getMenuStats = async (req, res) => {
    try {
        const db = await connectDB();
        const collection = db.collection("menuItems");

        const [
            totalItems,
            pendingItems,
            approvedItems,
            rejectedItems,
            inactiveItems,
        ] = await Promise.all([
            collection.countDocuments(),

            collection.countDocuments({
                status: "pending",
            }),

            collection.countDocuments({
                status: "approved",
            }),

            collection.countDocuments({
                status: "rejected",
            }),

            collection.countDocuments({
                status: "inactive",
            }),
        ]);

        return res.status(200).json({
            success: true,
            message: "Menu statistics fetched successfully.",
            data: {
                totalItems,
                pendingItems,
                approvedItems,
                rejectedItems,
                inactiveItems,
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

        // Allowed admin actions
        const allowedActions = [
            "USER_BLOCKED",
            "USER_UNBLOCKED",
            "MENU_APPROVED",
            "MENU_REJECTED",
            "MENU_STATUS_UPDATED",
            "MENU_DELETED",
            "ORDER_STATUS_UPDATED",
        ];

        const { action, adminId } = req.query;

        // Filter by action
        if (action) {
            if (!allowedActions.includes(action)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid activity action.",
                });
            }
        }

        const filter = {};

        if (action) {
            filter.action = action;
        }

        // Filter by admin ID
        if (adminId) {
            if (
                typeof adminId !== "string" ||
                !adminId.trim()
            ) {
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


// Approve Pending Menu Item (Admin Only)
export const approveMenuItem = async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const menuItemId = new ObjectId(id);
        const now = new Date();

        const result = await db.collection("menuItems").updateOne(
            {
                _id: menuItemId,
                status: "pending",
            },
            {
                $set: {
                    status: "approved",
                    approvedAt: now,
                    approvedBy: req.user.sub,
                    updatedAt: now,
                },
            }
        );

        if (result.matchedCount === 0) {
            const item = await db.collection("menuItems").findOne({
                _id: menuItemId,
            });

            if (!item) {
                return res.status(404).json({
                    success: false,
                    message: "Menu item not found.",
                });
            }

            return res.status(409).json({
                success: false,
                message: "Only pending menu items can be approved.",
            });
        }

        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_APPROVED",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin approved menu item: ${result.modifiedCount ? id : ""}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item approved successfully.",
        });

    } catch (error) {
        console.error("Approve Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to approve menu item.",
        });
    }
};

// Reject Pending Menu Item (Admin Only)
export const rejectMenuItem = async (req, res) => {
    try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const db = await connectDB();
        const menuItemId = new ObjectId(id);
        const now = new Date();

        const result = await db.collection("menuItems").updateOne(
            {
                _id: menuItemId,
                status: "pending",
            },
            {
                $set: {
                    status: "rejected",
                    rejectedAt: now,
                    rejectedBy: req.user.sub,
                    updatedAt: now,
                },
            }
        );

        if (result.matchedCount === 0) {
            const item = await db.collection("menuItems").findOne({
                _id: menuItemId,
            });

            if (!item) {
                return res.status(404).json({
                    success: false,
                    message: "Menu item not found.",
                });
            }

            return res.status(409).json({
                success: false,
                message: "Only pending menu items can be rejected.",
            });
        }

        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_REJECTED",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin rejected menu item: ${id}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item rejected successfully.",
        });

    } catch (error) {
        console.error("Reject Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to reject menu item.",
        });
    }
};

// Update Menu Item Publication Status (Admin Only)
export const updateMenuItemStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        if (!["approved", "inactive"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be approved or inactive.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("menuItems");
        const menuItemId = new ObjectId(id);
        const now = new Date();

        const item = await collection.findOne({
            _id: menuItemId,
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        if (!["approved", "inactive"].includes(item.status)) {
            return res.status(409).json({
                success: false,
                message: "Only approved or inactive items can change publication status.",
            });
        }

        const result = await collection.updateOne(
            {
                _id: menuItemId,
                status: item.status,
            },
            {
                $set: {
                    status,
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

        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_STATUS_UPDATED",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin changed ${item.itemName} status to ${status}.`,
            createdAt: now,
        });

        return res.status(200).json({
            success: true,
            message: "Menu item status updated successfully.",
            data: {
                id: menuItemId,
                status,
            },
        });

    } catch (error) {
        console.error("Update Menu Item Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update menu item status.",
        });
    }
};

// Delete Menu Item (Admin Only)
export const deleteAdminMenuItem = async (req, res) => {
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

        const item = await collection.findOne({
            _id: menuItemId,
        });

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Menu item not found.",
            });
        }

        await collection.deleteOne({
            _id: menuItemId,
        });

        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "MENU_DELETED",
            targetId: menuItemId,
            targetType: "menu_item",
            description: `Admin deleted menu item: ${item.itemName}.`,
            createdAt: new Date(),
        });

        return res.status(200).json({
            success: true,
            message: "Menu item deleted successfully.",
        });

    } catch (error) {
        console.error("Delete Admin Menu Item Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete menu item.",
        });
    }
};
export const getAllTransactions = async (req, res) => {
    try {
        const db = await connectDB();

        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;
        const status = req.query.status;

        if (!Number.isInteger(page) || !Number.isInteger(limit) ||
            page < 1 || limit < 1 || limit > 50) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        if (status && !["paid", "failed"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid transaction status.",
            });
        }

        const filter = status ? { status } : {};
        const collection = db.collection("transactions");

        const [transactions, total, revenueRows] = await Promise.all([
            collection.find(filter).sort({ createdAt: -1 })
                .skip((page - 1) * limit).limit(limit).toArray(),
            collection.countDocuments(filter),
            collection.aggregate([
                { $match: { status: "paid" } },
                { $group: { _id: null, total: { $sum: "$amount" } } },
            ]).toArray(),
        ]);

        const vendorMap = await getUsersMap(
            db,
            transactions.map((t) => t.vendorId),
            { name: 1, email: 1, image: 1, businessName: 1 }
        );

        const data = transactions.map((t) => ({
            ...t,
            vendor: vendorMap.get(String(t.vendorId)) || null,
        }));

        return res.status(200).json({
            success: true,
            message: "Transactions fetched successfully.",
            data,
            totalRevenue: revenueRows[0]?.total || 0,
            pagination: {
                totalTransactions: total,
                currentPage: page,
                totalPages: Math.ceil(total / limit),
                limit,
            },
        });
    } catch (error) {
        console.error("Get Transactions Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch transactions.",
        });
    }
};