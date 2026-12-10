
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import { getUsersMap } from "../utils/userLookup.js";
// Create a review for an accepted order
export const createReview = async (req, res) => {
    try {
        const customerId = req.user.sub;

        const { orderId, menuItemId, rating, comment } = req.body;

        // Validate IDs
        if (
            typeof orderId !== "string" ||
            !/^[0-9a-fA-F]{24}$/.test(orderId) ||
            typeof menuItemId !== "string" ||
            !/^[0-9a-fA-F]{24}$/.test(menuItemId)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order or menu item ID.",
            });
        }

        // Validate rating
        if (
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5.",
            });
        }

        // Validate comment
        if (
            typeof comment !== "string" ||
            comment.trim().length < 3 ||
            comment.trim().length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Review must be between 3 and 500 characters.",
            });
        }

        const db = await connectDB();

        const orderCollection = db.collection("orders");
        const reviewCollection = db.collection("reviews");

        // Find order belonging to the logged-in customer
        const order = await orderCollection.findOne({
            _id: new ObjectId(orderId),
            customerId,
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found.",
            });
        }

        // Only accepted orders can be reviewed
        if (order.status !== "accepted") {
            return res.status(403).json({
                success: false,
                message: "You can only review accepted orders.",
            });
        }

        // Check whether the item belongs to this order
        const orderedItem = order.items.find(
            item =>
                item.menuItemId?.toString() === menuItemId
        );

        if (!orderedItem) {
            return res.status(400).json({
                success: false,
                message: "This menu item does not belong to this order.",
            });
        }

        // Prevent duplicate reviews
        const existingReview = await reviewCollection.findOne({
            orderId: new ObjectId(orderId),
            menuItemId: new ObjectId(menuItemId),
            customerId,
        });

        if (existingReview) {
            return res.status(409).json({
                success: false,
                message: "You have already reviewed this menu item.",
            });
        }

        const now = new Date();

        const review = {
            orderId: new ObjectId(orderId),
            menuItemId: new ObjectId(menuItemId),
            customerId,
            vendorId: order.vendorId,
            itemName: orderedItem.itemName || orderedItem.name || "Menu Item",
            rating,
            comment: comment.trim(),
            vendorReply: "",
            createdAt: now,
            updatedAt: now,
        };

        const result = await reviewCollection.insertOne(review);

        return res.status(201).json({
            success: true,
            message: "Review submitted successfully.",
            data: {
                _id: result.insertedId,
                ...review,
            },
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "You have already reviewed this menu item.",
            });
        }

        console.error("Create Review Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to submit review.",
        });
    }
};


// Get reviews belonging to the logged-in vendor
export const getVendorReviews = async (req, res) => {
    try {
        const vendorId = req.user.sub;

        const db = await connectDB();

        const reviewCollection = db.collection("reviews");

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

        const query = { vendorId };

        const [reviews, totalReviews] = await Promise.all([
            reviewCollection
                .find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(safeLimit)
                .toArray(),

            reviewCollection.countDocuments(query),
        ]);

        // Get customer information
        const customerIds = [
            ...new Set(reviews.map(review => review.customerId)),
        ]
            .filter(id => /^[0-9a-fA-F]{24}$/.test(id))
            .map(id => new ObjectId(id));

        const customers = await db.collection("user")
            .find({
                _id: { $in: customerIds },
            })
            .project({
                name: 1,
                email: 1,
                image: 1,
            })
            .toArray();

        const customerMap = new Map(
            customers.map(customer => [
                customer._id.toString(),
                customer,
            ])
        );

        const reviewsWithCustomer = reviews.map(review => ({
            ...review,
            customer: customerMap.get(review.customerId) || null,
        }));

        // Calculate average rating
        const ratingStats = await reviewCollection.aggregate([
            { $match: query },
            {
                $group: {
                    _id: null,
                    averageRating: { $avg: "$rating" },
                    totalReviews: { $sum: 1 },
                },
            },
        ]).toArray();

        const stats = ratingStats[0] || {
            averageRating: 0,
            totalReviews: 0,
        };

        return res.status(200).json({
            success: true,
            message: "Vendor reviews retrieved successfully.",
            data: reviewsWithCustomer,
            stats: {
                averageRating: Number(stats.averageRating.toFixed(1)),
                totalReviews: stats.totalReviews,
            },
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(totalReviews / safeLimit),
                totalReviews,
                limit: safeLimit,
            },
        });

    } catch (error) {
        console.error("Get Vendor Reviews Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve vendor reviews.",
        });
    }
};
// Public: reviews of one menu item
export const getItemReviews = async (req, res) => {
    try {
        const { menuItemId } = req.params;

        if (!/^[0-9a-fA-F]{24}$/.test(menuItemId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid menu item ID.",
            });
        }

        const page = Number(req.query.page) || 1;
        const limit = Math.min(Number(req.query.limit) || 10, 50);

        if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("reviews");
        const query = { menuItemId: new ObjectId(menuItemId) };

        const [reviews, total, statsRows] = await Promise.all([
            collection.find(query).sort({ createdAt: -1 })
                .skip((page - 1) * limit).limit(limit).toArray(),
            collection.countDocuments(query),
            collection.aggregate([
                { $match: query },
                { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
            ]).toArray(),
        ]);

        const customerMap = await getUsersMap(
            db,
            reviews.map((r) => r.customerId),
            { name: 1, image: 1 }
        );

        // customerId, orderId, vendorId public response-এ যাবে না
        const data = reviews.map(({ customerId, orderId, vendorId, ...review }) => {
            const customer = customerMap.get(String(customerId));
            return {
                ...review,
                customer: {
                    name: customer?.name || "Customer",
                    image: customer?.image || "",
                },
            };
        });

        const stats = statsRows[0];

        return res.status(200).json({
            success: true,
            message: "Reviews retrieved successfully.",
            data,
            stats: {
                averageRating: stats ? Number(stats.average.toFixed(1)) : 0,
                totalReviews: stats ? stats.count : 0,
            },
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(total / limit),
                totalReviews: total,
                limit,
            },
        });
    } catch (error) {
        console.error("Get Item Reviews Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve reviews.",
        });
    }
};

// Customer: own reviews (optionally for one order)
export const getMyReviews = async (req, res) => {
    try {
        const customerId = req.user.sub;
        const { orderId } = req.query;
        const query = { customerId };

        if (orderId !== undefined) {
            if (typeof orderId !== "string" || !/^[0-9a-fA-F]{24}$/.test(orderId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid order ID.",
                });
            }
            query.orderId = new ObjectId(orderId);
        }

        const db = await connectDB();
        const reviews = await db.collection("reviews")
            .find(query)
            .sort({ createdAt: -1 })
            .limit(100)
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Your reviews retrieved successfully.",
            data: reviews,
        });
    } catch (error) {
        console.error("Get My Reviews Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your reviews.",
        });
    }
};

// Vendor: reply to a review on own item
export const replyToReview = async (req, res) => {
    try {
        const vendorId = req.user.sub;
        const { id } = req.params;
        const { reply } = req.body;

        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid review ID.",
            });
        }

        if (
            typeof reply !== "string" ||
            reply.trim().length < 2 ||
            reply.trim().length > 500
        ) {
            return res.status(400).json({
                success: false,
                message: "Reply must be between 2 and 500 characters.",
            });
        }

        const db = await connectDB();
        const now = new Date();

        const result = await db.collection("reviews").updateOne(
            { _id: new ObjectId(id), vendorId },
            {
                $set: {
                    vendorReply: reply.trim(),
                    vendorRepliedAt: now,
                    updatedAt: now,
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Review not found.",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Reply saved successfully.",
        });
    } catch (error) {
        console.error("Reply To Review Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to save reply.",
        });
    }
};