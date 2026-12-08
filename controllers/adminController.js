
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
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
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

        // Block user
        await db.collection("user").updateOne(
            {
                _id: userId,
                role: { $in: ["customer", "vendor"] },
                isBlocked: { $ne: true },
            },
            {
                $set: {
                    isBlocked: true,
                    updatedAt: new Date(),
                },
            }
        );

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
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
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

        // Unblock user
        await db.collection("user").updateOne(
            {
                _id: userId,
                role: { $in: ["customer", "vendor"] },
                isBlocked: true,
            },
            {
                $set: {
                    isBlocked: false,
                    updatedAt: new Date(),
                },
            }
        );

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
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid user ID.",
            });
        }

        const db = await connectDB();

        // Find user by ID
        const user = await db.collection("user").findOne(
            {
                _id: new ObjectId(id),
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

        return res.status(200).json({
            success: true,
            message: "User fetched successfully.",
            data: user,
        });

    } catch (error) {
        console.error("Get Single User Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch user.",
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
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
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

        return res.status(200).json({
            success: true,
            message: "Order fetched successfully.",
            data: order,
        });

    } catch (error) {
        console.error("Get Single Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch order.",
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


// Get All Menu Items with Pagination, Search and Vendor Filter
export const getAllMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;
        const search = (req.query.search || "").trim();
        const vendorId = req.query.vendorId;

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

        // Create filter
        const filter = {};

        // Search by menu item name
        if (search) {
            filter.name = {
                $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
                $options: "i",
            };
        }

        // Filter by Vendor ID
        if (vendorId) {
            filter.vendorId = vendorId;
        }

        const skip = (page - 1) * limit;

        // Fetch menu items
        const menuItems = await db.collection("menuItems")
            .find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        // Count filtered menu items
        const totalMenuItems = await db.collection("menuItems")
            .countDocuments(filter);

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
