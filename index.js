import express from "express";
import cors from "cors";
import "dotenv/config";

import connectDB from "./config/db.js";
import errorHandler from "./middleware/errorHandler.js";
import menuRoutes from "./routes/menuRoutes.js";
import publicMenuRoutes from "./routes/publicMenuRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import vendorOrderRoutes from "./routes/vendorOrderRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import { stripeWebhook } from "./controllers/stripeWebhookController.js";
import favoriteRoutes from "./routes/favoriteRoutes.js";
import addressRoutes from "./routes/addressRoutes.js";















const app = express();

const allowedOrigins = (process.env.CLIENT_URL || "")
    .split(",")
    .map((url) => url.trim().replace(/\/$/, ""))
    .filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
}));

app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    stripeWebhook
);

app.use(express.json({ limit: "1mb" }));


let indexesReady = false;

const ensureIndexes = async () => {
    if (indexesReady) return;

    const db = await connectDB();

    try {
        await db.collection("transactions").createIndex(
            { stripeSessionId: 1 },
            { unique: true }
        );

        await db.collection("reviews").createIndex(
            { orderId: 1, menuItemId: 1, customerId: 1 },
            { unique: true, name: "unique_customer_order_item_review" }
        );
        await db.collection("favorites").createIndex(
            { customerId: 1, menuItemId: 1 },
            {
                unique: true,
                name: "unique_customer_favorite",
            }
        );
        indexesReady = true;
        console.log("Database indexes are ready.");
    } catch (error) {
        console.error("Index creation failed:", error.message);
    }
};

if (process.env.VERCEL) {
    app.use(async (req, res, next) => {
        try {
            await ensureIndexes();
            next();
        } catch (error) {
            next(error);
        }
    });
}

// Routes
app.get("/", (req, res) => {
    res.send("PizzaHub Backend is Running!");
});

app.get("/api/health", (req, res) => {
    res.status(200).json({ success: true, message: "OK" });
});

app.use("/api/profile", profileRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/public/menu", publicMenuRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/addresses", addressRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/vendor/orders", vendorOrderRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reviews", reviewRoutes);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: `Route ${req.method} ${req.originalUrl} not found.`,
    });
});

app.use(errorHandler);


const startServer = async () => {
    try {
        await ensureIndexes();

        const PORT = process.env.PORT || 5000;

        app.listen(PORT, () => {
            console.log(`PizzaHub Server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server Startup Failed:", error);
        process.exit(1);
    }
};

if (!process.env.VERCEL) {
    startServer();
}

export default app;