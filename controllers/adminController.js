
import connectDB from "../config/db.js";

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
