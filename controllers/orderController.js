import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";


const createOrder = async (req, res) => {
    try {
        const customerId = req.user.sub;

        const { items, deliveryAddress, phone } = req.body;

        // Validate order items
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Please add at least one item to your order.",
            });
        }

        // Prevent excessively large orders
        if (items.length > 50) {
            return res.status(400).json({
                success: false,
                message: "You cannot order more than 50 different items.",
            });
        }

        // Validate delivery address
        if (
            typeof deliveryAddress !== "string" ||
            !deliveryAddress.trim() ||
            deliveryAddress.trim().length < 5 ||
            deliveryAddress.trim().length > 300
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid delivery address (5-300 characters).",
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
            // Ensure each item is a valid object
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

            // Validate menu item ID and quantity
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

            // Prevent duplicate menu items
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

        // Convert IDs into MongoDB ObjectIds
        const menuItemIds = items.map(
            item => new ObjectId(item.menuItemId)
        );

        // Fetch available and admin-approved menu items
        const menuItems = await db.collection("menuItems")
            .find({
                _id: { $in: menuItemIds },
                available: true,
                isAdminHidden: { $ne: true },
            })
            .toArray();

        if (menuItems.length !== items.length) {
            return res.status(400).json({
                success: false,
                message: "One or more menu items are unavailable.",
            });
        }

        // Validate database menu item data
        for (const menuItem of menuItems) {
            if (
                typeof menuItem.name !== "string" ||
                !menuItem.name.trim() ||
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
            ...new Set(menuItems.map(item => item.vendorId))
        ];

        if (vendorIds.length !== 1) {
            return res.status(400).json({
                success: false,
                message: "Please order from one vendor at a time.",
            });
        }

        // Create order items using actual database prices
        const orderItems = items.map(cartItem => {
            const menuItem = menuItems.find(
                item =>
                    item._id.toString() === cartItem.menuItemId.toLowerCase()
            );

            return {
                menuItemId: menuItem._id,
                vendorId: menuItem.vendorId,
                name: menuItem.name,
                price: menuItem.price,
                quantity: cartItem.quantity,
                imageUrl: menuItem.imageUrl || "",
            };
        });

        // Calculate total using actual database prices
        const subtotal = orderItems.reduce(
            (total, item) => total + item.price * item.quantity,
            0
        );

        // Validate calculated amount
        if (!Number.isFinite(subtotal) || subtotal <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid order total.",
            });
        }

        // Create order document
        const order = {
            customerId,
            vendorId: vendorIds[0],
            items: orderItems,
            deliveryAddress: deliveryAddress.trim(),
            phone: phone.trim(),
            subtotal,
            totalAmount: subtotal,
            status: "pending",
            createdAt: new Date(),
            updatedAt: new Date(),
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


const getMyOrders = async (req, res) => {
    try {
        const customerId = req.user.sub;

        const db = await connectDB();

        // Pagination
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit) || 10)
        );

        const skip = (page - 1) * limit;

        // Find orders belonging to this customer
        const query = { customerId };

        const orders = await db.collection("orders")
            .find(query)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        const totalOrders = await db.collection("orders")
            .countDocuments(query);

        return res.status(200).json({
            success: true,
            message: "Orders retrieved successfully.",
            data: orders,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalOrders / limit),
                totalOrders,
                limit,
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

const getSingleCustomerOrder = async (req, res) => {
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

        return res.status(200).json({
            success: true,
            message: "Order details retrieved successfully.",
            data: order,
        });

    } catch (error) {
        console.error("Get Single Customer Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve order details.",
        });
    }
};




const cancelCustomerOrder = async (req, res) => {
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

        return res.status(200).json({
            success: true,
            message: "Order cancelled successfully.",
        });

    } catch (error) {
        console.error("Cancel Customer Order Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to cancel order.",
        });
    }
};





const getVendorOrders = async (req, res) => {
    try {
        const vendorId = req.user.sub;

        const db = await connectDB();

        // Pagination
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(
            50,
            Math.max(1, parseInt(req.query.limit) || 10)
        );

        const skip = (page - 1) * limit;

        // Find orders belonging to this vendor
        const query = { vendorId };

        const orders = await db.collection("orders")
            .find(query)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .toArray();

        const totalOrders = await db.collection("orders")
            .countDocuments(query);

        return res.status(200).json({
            success: true,
            message: "Vendor orders retrieved successfully.",
            data: orders,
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


const updateOrderStatus = async (req, res) => {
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

        // Define allowed status transitions
        const statusTransitions = {
            pending: ["confirmed", "cancelled"],
            confirmed: ["preparing", "cancelled"],
            preparing: ["out_for_delivery", "cancelled"],
            out_for_delivery: ["delivered"],
            delivered: [],
            cancelled: [],
        };

        // Validate requested status
        if (
            typeof status !== "string" ||
            !Object.values(statusTransitions)
                .flat()
                .includes(status)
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

        // Validate status transition
        const allowedNextStatuses = statusTransitions[order.status];

        if (!allowedNextStatuses?.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Cannot change order status from ${order.status} to ${status}.`,
            });
        }
        const now = new Date();

        const historyEntry = {
            previousStatus: order.status,
            newStatus: status,
            changedBy: vendorId,
            changedByRole: "vendor",
            changedAt: now,
        };
        // Atomic update: previous status must still match
        const result = await orderCollection.updateOne(
            {
                _id: orderId,
                vendorId,
                status: order.status,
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
                message: "Order status was changed by another request. Please refresh and try again.",
            });
        }

        // Get updated order
        const updatedOrder = await orderCollection.findOne({
            _id: orderId,
            vendorId,
        });

        return res.status(200).json({
            success: true,
            message: "Order status updated successfully.",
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

        const allowedStatuses = [
            "pending",
            "confirmed",
            "preparing",
            "out_for_delivery",
            "delivered",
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

        if (order.status === status) {
            return res.status(400).json({
                success: false,
                message: "Order already has this status.",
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

        // Update order status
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

export {
    createOrder,
    getMyOrders,
    getSingleCustomerOrder,
    cancelCustomerOrder,
    getVendorOrders,
    updateOrderStatus,


};