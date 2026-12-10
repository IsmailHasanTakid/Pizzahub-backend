import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";

const checkMenuLimit = async (req, res, next) => {
    try {
        const db = await connectDB();

        // Find vendor using verified JWT user ID
        const vendor = await db.collection("user").findOne({
            _id: new ObjectId(req.user.sub),
        });

        if (!vendor) {
            return res.status(404).json({
                success: false,
                message: "Vendor account not found.",
            });
        }

        // Prevent blocked vendors
        if (vendor.isBlocked) {
            return res.status(403).json({
                success: false,
                message: "Your account has been blocked.",
            });
        }

        // Premium only if plan is premium AND not expired
        const isPremium =
            vendor.subscriptionPlan === "premium" &&
            vendor.subscriptionExpiresAt &&
            new Date(vendor.subscriptionExpiresAt) > new Date();

        if (isPremium) {
            return next();
        }

        // Count pending and approved menu items
        const menuCount = await db.collection("menuItems").countDocuments({
            vendorId: req.user.sub,
            status: { $in: ["pending", "approved"] },
        });

        // Free plan allows maximum 3 menu slots
        if (menuCount >= 3) {
            return res.status(403).json({
                success: false,
                code: "MENU_LIMIT_REACHED",
                message: "Free plan allows a maximum of 3 menu items. Upgrade to Premium for unlimited items.",
            });
        }

        return next();
    } catch (error) {
        console.error("Menu Limit Check Failed:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to verify your subscription plan.",
        });
    }
};

export default checkMenuLimit;