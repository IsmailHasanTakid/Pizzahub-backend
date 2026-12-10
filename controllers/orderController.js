import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import { getUsersMap } from "../utils/userLookup.js";
import { isPremiumVendor } from "../utils/subscription.js";


export const createOrder = async (req, res) => {
    try {
        const customerId = req.user.sub;

        const {
            items,
            deliveryAddress,
            deliveryDate,
            message,
            phone,
        } = req.body;

        // Validate order items
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please add at least one item to your order.",
            });
        }

        if (items.length > 50) {
            return res.status(400).json({
                success: false,
                message: "You cannot order more than 50 different items.",
            });
        }

        // Validate delivery address
        if (
            typeof deliveryAddress !== "string" ||
            deliveryAddress.trim().length < 5 ||
            deliveryAddress.trim().length > 300
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid delivery address.",
            });
        }

        // Validate delivery date
        if (
            typeof deliveryDate !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid delivery date.",
            });
        }

        const parsedDate = new Date(`${deliveryDate}T00:00:00.000Z`);

        if (
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10) !== deliveryDate ||
            deliveryDate <= new Date().toISOString().slice(0, 10)
        ) {
            return res.status(400).json({
                success: false,
                message: "Delivery date must be a valid future date.",
            });
        }

        // Validate message
        if (
            typeof message !== "string" ||
            message.trim().length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Message must not exceed 500 characters.",
            });
        }

        // Validate phone number
        if (
            typeof phone !== "string" ||
            !/^[0-9+\-\s()]{7,20}$/.test(phone.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid phone number.",
            });
        }

        // Validate item IDs and quantities
        const seenIds = new Set();

        for (const item of items) {
            if (
                !item ||
                typeof item !== "object" ||
                Array.isArray(item)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid order item.",
                });
            }

            if (
                typeof item.menuItemId !== "string" ||
                !/^[0-9a-fA-F]{24}$/.test(item.menuItemId) ||
                !Number.isInteger(item.quantity) ||
                item.quantity < 1 ||
                item.quantity > 20
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid menu item or quantity.",
                });
            }

            const normalizedId = item.menuItemId.toLowerCase();

            if (seenIds.has(normalizedId)) {
                return res.status(400).json({
                    success: false,
                    message: "Duplicate menu items are not allowed.",
                });
            }

            seenIds.add(normalizedId);
        }

        const db = await connectDB();

        const menuItemIds = items.map(
            item => new ObjectId(item.menuItemId)
        );

        // Fetch only approved menu items
        const menuItems = await db.collection("menuItems")
            .find({
                _id: { $in: menuItemIds },
                status: "approved",
            })
            .toArray();

        if (menuItems.length !== items.length) {
            return res.status(400).json({
                success: false,
                message: "One or more menu items are unavailable.",
            });
        }

        // Validate menu item data
        for (const menuItem of menuItems) {
            if (
                typeof menuItem.itemName !== "string" ||
                !menuItem.itemName.trim() ||
                typeof menuItem.price !== "number" ||
                !Number.isFinite(menuItem.price) ||
                menuItem.price <= 0 ||
                typeof menuItem.vendorId !== "string" ||
                !menuItem.vendorId
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid menu item data.",
                });
            }
        }

        // One order can contain items from only one vendor
        const vendorIds = [
            ...new Set(menuItems.map(item => item.vendorId)),
        ];

        if (vendorIds.length !== 1) {
            return res.status(400).json({
                success: false,
                message: "Please order from one vendor at a time.",
            });
        }

        const vendorId = vendorIds[0];

        // Prevent vendors from ordering their own items
        if (vendorId === customerId) {
            return res.status(403).json({
                success: false,
                message: "You cannot order your own menu items.",
            });
        }

        // Prevent duplicate active orders for the same items and date
        const existingOrder = await db.collection("orders").findOne({
            customerId,
            deliveryDate,
            status: { $in: ["pending", "accepted"] },
            items: {
                $elemMatch: {
                    menuItemId: { $in: menuItemIds },
                },
            },
        });

        if (existingOrder) {
            return res.status(409).json({
                success: false,
                message: "You already have an active order for one or more selected items on this delivery date.",
            });
        }

        // Create order items using database information
        const orderItems = items.map(cartItem => {
            const menuItem = menuItems.find(
                item =>
                    item._id.toString() ===
                    cartItem.menuItemId.toLowerCase()
            );

            return {
                menuItemId: menuItem._id,
                vendorId: menuItem.vendorId,
                itemName: menuItem.itemName,
                price: menuItem.price,
                quantity: cartItem.quantity,
                images: menuItem.images || [],
            };
        });

        // Calculate total using database prices
        const subtotal = orderItems.reduce(
            (total, item) =>
                total + item.price * item.quantity,
            0
        );

        if (!Number.isFinite(subtotal) || subtotal <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid order total.",
            });
        }

        // Create order document
        const now = new Date();

        const order = {
            customerId,
            vendorId,
            items: orderItems,
            deliveryDate,
            deliveryAddress: deliveryAddress.trim(),
            message: message.trim(),
            phone: phone.trim(),
            subtotal,
            totalAmount: subtotal,
            status: "pending",
            createdAt: now,
            updatedAt: now,
        };

        const result = await db.collection("orders").insertOne(order);

        return res.status(201).json({
            success: true,
            message: "Order placed successfully.",
            data: {
                orderId: result.insertedId,
                ...order,
            },
        });

    } catch (error) {
        console.error("Create Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to place order.",
        });
    }
};



export const getMyOrders = async (req, res) => {
    try {
        const customerId = req.user.sub;

        const db = await connectDB();

        // Pagination
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 10;

        if (
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        const safeLimit = Math.min(limit, 50);
        const skip = (page - 1) * safeLimit;

        // Find customer's orders
        const query = { customerId };

        const [orders, totalOrders] = await Promise.all([
            db.collection("orders")
                .find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(safeLimit)
                .toArray(),

            db.collection("orders").countDocuments(query),
        ]);

        // Get vendor information (handles ObjectId/string mismatch)
        const vendorMap = await getUsersMap(
            db,
            orders.map((order) => order.vendorId),
            { name: 1, image: 1, businessName: 1, email: 1 }
        );

        const ordersWithVendor = orders.map((order) => ({
            ...order,
            vendor: vendorMap.get(String(order.vendorId)) || null,
        }));

        return res.status(200).json({
            success: true,
            message: "Orders retrieved successfully.",
            data: ordersWithVendor,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalOrders / safeLimit),
                totalOrders,
                limit: safeLimit,
            },
        });

    } catch (error) {
        console.error("Get My Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve orders.",
        });
    }
};



export const getSingleCustomerOrder = async (req, res) => {
    try {
        const customerId = req.user.sub;
        const { id } = req.params;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        const db = await connectDB();

        // Find order belonging to the logged-in customer
        const order = await db.collection("orders").findOne({
            _id: new ObjectId(id),
            customerId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Find vendor information (handles ObjectId/string mismatch)
        const vendorMap = await getUsersMap(db, [order.vendorId], {
            name: 1,
            email: 1,
            image: 1,
            businessName: 1,
        });

        return res.status(200).json({
            success: true,
            message: "Order details retrieved successfully.",
            data: {
                ...order,
                vendor: vendorMap.get(String(order.vendorId)) || null,
            },
        });

    } catch (error) {
        console.error("Get Single Customer Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve order details.",
        });
    }
};





export const cancelCustomerOrder = async (req, res) => {
    try {
        const customerId = req.user.sub;
        const { id } = req.params;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("orders");
        const orderId = new ObjectId(id);

        // Find order belonging to the customer
        const order = await collection.findOne({
            _id: orderId,
            customerId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Only pending orders can be cancelled by customers
        if (order.status !== "pending") {
            return res.status(400).json({
                success: false,
                message: "Only pending orders can be cancelled.",
            });
        }

        const now = new Date();

        // Create audit history entry
        const historyEntry = {
            previousStatus: order.status,
            newStatus: "cancelled",
            changedBy: customerId,
            changedByRole: "customer",
            changedAt: now,
        };

        // Update order status and save history atomically
        const result = await collection.updateOne(
            {
                _id: orderId,
                customerId,
                status: "pending",
            },
            {
                $set: {
                    status: "cancelled",
                    updatedAt: now,
                },
                $push: {
                    statusHistory: historyEntry,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "Order could not be cancelled. Please refresh and try again.",
            });
        }

        const updatedOrder = await collection.findOne({
            _id: orderId,
            customerId,
        });

        return res.status(200).json({
            success: true,
            message: "Order cancelled successfully.",
            data: updatedOrder,
        });
    } catch (error) {
        console.error("Cancel Customer Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to cancel order.",
        });
    }
};




export const getVendorOrders = async (req, res) => {
    try {
        const vendorId = req.user.sub;

        const db = await connectDB();
        const collection = db.collection("orders");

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

        // Allowed order statuses
        const allowedStatuses = [
            "pending",
            "accepted",
            "rejected",
            "cancelled",
        ];

        const { status } = req.query;

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status.",
            });
        }

        // Find vendor orders
        const query = { vendorId };

        if (status) {
            query.status = status;
        }

        const skip = (page - 1) * limit;

        const [orders, totalOrders] = await Promise.all([
            collection
                .find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .toArray(),

            collection.countDocuments(query),
        ]);

        // Get customer information (handles ObjectId/string mismatch)
        const customerMap = await getUsersMap(
            db,
            orders.map((order) => order.customerId),
            { name: 1, email: 1, image: 1 }
        );

        // Attach customer information
        const ordersWithCustomer = orders.map((order) => ({
            ...order,
            customer: customerMap.get(String(order.customerId)) || null,
        }));

        return res.status(200).json({
            success: true,
            message: "Vendor orders retrieved successfully.",
            data: ordersWithCustomer,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalOrders / limit),
                totalOrders,
                limit,
            },
        });

    } catch (error) {
        console.error("Get Vendor Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve vendor orders.",
        });
    }
};




export const updateOrderStatus = async (req, res) => {
    try {
        const vendorId = req.user.sub;
        const { id } = req.params;
        const { status } = req.body;

        // Validate order ID
        if (
            typeof id !== "string" ||
            !/^[0-9a-fA-F]{24}$/.test(id)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        // Vendor can only accept or reject orders
        const allowedStatuses = ["accepted", "rejected"];

        if (
            typeof status !== "string" ||
            !allowedStatuses.includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status.",
            });
        }

        const db = await connectDB();
        const orderCollection = db.collection("orders");

        const orderId = new ObjectId(id);

        // Find order belonging to this vendor
        const order = await orderCollection.findOne({
            _id: orderId,
            vendorId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Only pending orders can be accepted or rejected
        if (order.status !== "pending") {
            return res.status(400).json({
                success: false,
                message: "Only pending orders can be accepted or rejected.",
            });
        }

        const now = new Date();

        // Create status history entry
        const historyEntry = {
            previousStatus: "pending",
            newStatus: status,
            changedBy: vendorId,
            changedByRole: "vendor",
            changedAt: now,
        };

        // Atomic update
        const result = await orderCollection.updateOne(
            {
                _id: orderId,
                vendorId,
                status: "pending",
            },
            {
                $set: {
                    status,
                    updatedAt: now,
                },
                $push: {
                    statusHistory: historyEntry,
                },
            }
        );

        // Detect concurrent modification
        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "Order status was already changed. Please refresh and try again.",
            });
        }

        // Get updated order
        const updatedOrder = await orderCollection.findOne({
            _id: orderId,
            vendorId,
        });

        return res.status(200).json({
            success: true,
            message: `Order ${status} successfully.`,
            data: updatedOrder,
        });

    } catch (error) {
        console.error("Update Order Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update order status.",
        });
    }
};

// Update Order Status with Audit History (Admin Only)


export const updateAdminOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        // Validate order ID
        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order ID.",
            });
        }

        // Allowed status transitions
        const statusTransitions = {
            pending: ["accepted", "rejected", "cancelled"],
            accepted: ["cancelled"],
            rejected: [],
            cancelled: [],
        };

        const allowedStatuses = [
            "pending",
            "accepted",
            "rejected",
            "cancelled",
        ];

        if (
            typeof status !== "string" ||
            !allowedStatuses.includes(status)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("orders");
        const orderId = new ObjectId(id);

        // Find order
        const order = await collection.findOne({
            _id: orderId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Prevent invalid status transitions
        if (!statusTransitions[order.status]?.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot change order status from ${order.status} to ${status}.`,
            });
        }

        const now = new Date();

        // Create status history entry
        const historyEntry = {
            previousStatus: order.status,
            newStatus: status,
            changedBy: req.user.sub,
            changedByRole: "admin",
            changedAt: now,
        };

        // Update order status atomically
        const result = await collection.updateOne(
            {
                _id: orderId,
                status: order.status,
            },
            {
                $set: {
                    status,
                    updatedAt: now,
                    adminStatusUpdatedBy: req.user.sub,
                    adminStatusUpdatedAt: now,
                },
                $push: {
                    statusHistory: historyEntry,
                },
            }
        );

        if (result.modifiedCount === 0) {
            return res.status(409).json({
                success: false,
                message: "Order status was changed by another request. Please refresh and try again.",
            });
        }

        // Save admin activity log
        await db.collection("adminLogs").insertOne({
            adminId: req.user.sub,
            action: "ORDER_STATUS_UPDATED",
            targetId: orderId,
            targetType: "order",
            description: `Admin changed order status from ${order.status} to ${status}.`,
            createdAt: now,
        });

        const updatedOrder = await collection.findOne({
            _id: orderId,
        });

        return res.status(200).json({
            success: true,
            message: "Order status updated successfully.",
            data: updatedOrder,
        });

    } catch (error) {
        console.error("Admin Update Order Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update order status.",
        });
    }
};


export const getVendorStats = async (req, res) => {
    try {
        const vendorId = req.user.sub;
        const db = await connectDB();

        const menuCollection = db.collection("menuItems");
        const orderCollection = db.collection("orders");

        // Last 7 days including today
        const since = new Date();
        since.setUTCHours(0, 0, 0, 0);
        since.setUTCDate(since.getUTCDate() - 6);

        const [
            totalMenuItems,
            activeMenuItems,
            statusRows,
            dailyRows,
            premium,
            vendor,
        ] = await Promise.all([
            menuCollection.countDocuments({ vendorId }),
            menuCollection.countDocuments({ vendorId, status: "approved" }),

            orderCollection.aggregate([
                { $match: { vendorId } },
                { $group: { _id: "$status", count: { $sum: 1 } } },
            ]).toArray(),

            orderCollection.aggregate([
                { $match: { vendorId, createdAt: { $gte: since } } },
                {
                    $group: {
                        _id: {
                            $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
                        },
                        orders: { $sum: 1 },
                    },
                },
            ]).toArray(),

            isPremiumVendor(db, vendorId),

            db.collection("user").findOne(
                { _id: new ObjectId(vendorId) },
                { projection: { subscriptionExpiresAt: 1 } }
            ),
        ]);

        const ordersByStatus = { pending: 0, accepted: 0, rejected: 0, cancelled: 0 };

        statusRows.forEach((row) => {
            if (row._id in ordersByStatus) {
                ordersByStatus[row._id] = row.count;
            }
        });

        const dailyMap = new Map(dailyRows.map((row) => [row._id, row.orders]));

        const last7Days = Array.from({ length: 7 }, (_, index) => {
            const day = new Date(since);
            day.setUTCDate(since.getUTCDate() + index);
            const key = day.toISOString().slice(0, 10);

            return { date: key, orders: dailyMap.get(key) || 0 };
        });

        return res.status(200).json({
            success: true,
            message: "Vendor statistics retrieved successfully.",
            data: {
                totalMenuItems,
                activeMenuItems,
                pendingOrders: ordersByStatus.pending,
                acceptedOrders: ordersByStatus.accepted,
                ordersByStatus,
                last7Days,
                subscriptionPlan: premium ? "premium" : "free",
                subscriptionExpiresAt: premium
                    ? vendor?.subscriptionExpiresAt || null
                    : null,
            },
        });
    } catch (error) {
        console.error("Get Vendor Stats Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve vendor statistics.",
        });
    }
};
export const getCustomerStats = async (req, res) => {
    try {
        const customerId = req.user.sub;
        const db = await connectDB();

        const rows = await db.collection("orders").aggregate([
            { $match: { customerId } },
            { $group: { _id: "$status", count: { $sum: 1 } } },
        ]).toArray();

        const counts = Object.fromEntries(rows.map((r) => [r._id, r.count]));

        return res.status(200).json({
            success: true,
            message: "Customer statistics retrieved successfully.",
            data: {
                total: rows.reduce((sum, r) => sum + r.count, 0),
                pending: counts.pending || 0,
                accepted: counts.accepted || 0,
                rejected: counts.rejected || 0,
                cancelled: counts.cancelled || 0,
            },
        });
    } catch (error) {
        console.error("Get Customer Stats Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve customer statistics.",
        });
    }
};
