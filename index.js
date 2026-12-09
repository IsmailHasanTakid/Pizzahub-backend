
import express from "express";
import cors from "cors";
import "dotenv/config";

import verifyToken from "./middleware/verifyToken.js";
import connectDB from "./config/db.js";
import menuRoutes from "./routes/menuRoutes.js";
import errorHandler from "./middleware/errorHandler.js";
import publicMenuRoutes from "./routes/publicMenuRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import vendorOrderRoutes from "./routes/vendorOrderRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import { stripeWebhook } from "./controllers/stripeWebhookController.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";




const app = express();

// Middleware
app.use(cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
}));

app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeWebhook);

app.use(express.json());


app.use("/api/profile", profileRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/public/menu", publicMenuRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/vendor/orders", vendorOrderRoutes);
app.use("/api/admin", adminRoutes);
// Test Route
app.get("/", (req, res) => {
    res.send("PizzaHub Backend is Running!");
});
app.get("/api/protected", verifyToken, (req, res) => {
    res.status(200).json({
        success: true,
        message: "JWT Verification Successful!",
        user: req.user,
    });
});
// Start Server
const startServer = async () => {
    try {
        await connectDB();

        const PORT = process.env.PORT || 5000;

        app.listen(PORT, () => {
            console.log(`PizzaHub Server running on port ${PORT}`);
        });

    } catch (error) {
        console.error("Server Startup Failed:", error);
        process.exit(1);
    }
};
app.use(errorHandler);

startServer();

