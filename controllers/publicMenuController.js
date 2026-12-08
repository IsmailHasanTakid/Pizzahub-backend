
import connectDB from "../config/db.js";

const getPublicMenuItems = async (req, res) => {
    try {
        const db = await connectDB();

        // Get query parameters
        const {
            search = "",
            category,
            sort = "newest",
            page = "1",
            limit = "12",
        } = req.query;

        // Pagination
        const currentPage = Math.max(1, Number(page) || 1);
        const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));

        // Only show available menu items
        const filter = {
            available: true,
        };

        // Category filtering
        if (category && category !== "All") {
            filter.category = category;
        }

        // Search by pizza name
        if (search.trim()) {
            const safeSearch = search.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.name = {
                $regex: safeSearch,
                $options: "i",
            };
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

        // Total matching items
        const totalItems = await collection.countDocuments(filter);

        // Fetch menu items
        const items = await collection
            .find(filter)
            .project({
                vendorId: 0,
                imagePublicId: 0,
            })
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
        console.error("Public Menu Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve menu items.",
        });
    }
};

export {
    getPublicMenuItems,
};
