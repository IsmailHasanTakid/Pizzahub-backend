
import connectDB from "../config/db.js";

const checkMenuLimit = async (req, res, next) => {
    try {
        const db = await connectDB();

        // Find the vendor using the verified JWT email
        const vendor = await db.collection("user").findOne({
            email: req.user.email,
        });

        if (!vendor) {
            return res.status(404).json({
                success: false,
                message: "Vendor account not found.",
            });
        }

        // Prevent blocked vendors from creating menu items
        if (vendor.isBlocked) {
            return res.status(403).json({
                success: false,
                message: "Your account has been blocked.",
            });
        }

        // Premium vendors have unlimited menu items
        if (vendor.subscriptionPlan === "premium") {
            return next();
        }

        // Count the vendor's active menu items
        const activeMenuCount = await db.collection("menuItems").countDocuments({
            vendorId: req.user.sub,
            available: true,
        });

        if (activeMenuCount >= 3) {
            return res.status(403).json({
                success: false,
                message: "Free plan allows a maximum of 3 active menu items. Upgrade to Premium for unlimited items.",
            });
        }

        next();

    } catch (error) {
        console.error("Menu Limit Check Failed:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to verify your subscription plan.",
        });
    }
};

export default checkMenuLimit;
