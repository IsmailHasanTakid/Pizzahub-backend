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

        // Validate delivery information
        if (
            typeof deliveryAddress !== "string" ||
            !deliveryAddress.trim() ||
            typeof phone !== "string" ||
            !phone.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Delivery address and phone are required.",
            });
        }

        // Validate item IDs and quantities
        const seenIds = new Set();

        for (const item of items) {
            if (
                !item.menuItemId ||
                !ObjectId.isValid(item.menuItemId) ||
                !Number.isInteger(item.quantity) ||
                item.quantity < 1 ||
                item.quantity > 20
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid menu item or quantity.",
                });
            }

            if (seenIds.has(item.menuItemId)) {
                return res.status(400).json({
                    success: false,
                    message: "Duplicate menu items are not allowed.",
                });
            }

            seenIds.add(item.menuItemId);
        }

        const db = await connectDB();

        const menuItemIds = items.map(
            item => new ObjectId(item.menuItemId)
        );

        // Fetch actual menu items from database
        const menuItems = await db.collection("menuItems")
            .find({
                _id: { $in: menuItemIds },
                available: true,
            })
            .toArray();

        if (menuItems.length !== items.length) {
            return res.status(400).json({
                success: false,
                message: "One or more menu items are unavailable.",
            });
        }

        // One order can contain items from only one vendor
        const vendorIds = [...new Set(
            menuItems.map(item => item.vendorId)
        )];

        if (vendorIds.length !== 1) {
            return res.status(400).json({
                success: false,
                message: "Please order from one vendor at a time.",
            });
        }

        // Create order items using database prices
        const orderItems = items.map(cartItem => {
            const menuItem = menuItems.find(
                item => item._id.toString() === cartItem.menuItemId
            );

            return {
                menuItemId: menuItem._id,
                vendorId: menuItem.vendorId,
                name: menuItem.name,
                price: menuItem.price,
                quantity: cartItem.quantity,
                imageUrl: menuItem.imageUrl,
            };
        });

        // Calculate total using actual database prices
        const subtotal = orderItems.reduce(
            (total, item) => total + item.price * item.quantity,
            0
        );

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
        if (!ObjectId.isValid(id)) {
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

        const db = await connectDB();

        // Find order belonging to this vendor
        const order = await db.collection("orders").findOne({
            _id: new ObjectId(id),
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

        // Update order status
        await db.collection("orders").updateOne(
            {
                _id: new ObjectId(id),
                vendorId,
            },
            {
                $set: {
                    status,
                    updatedAt: new Date(),
                },
            }
        );

        const updatedOrder = await db.collection("orders").findOne({
            _id: new ObjectId(id),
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


export { createOrder, getMyOrders, getVendorOrders, updateOrderStatus };