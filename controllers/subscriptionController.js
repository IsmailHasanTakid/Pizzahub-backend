import { stripe } from "../utils/stripe.js";
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";

export const createCheckoutSession = async (req, res, next) => {
    try {
        const session = await stripe.checkout.sessions.create({
            mode: "payment",
            line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
            customer_email: req.user.email,
            metadata: { vendorId: req.user.sub }, // webhook-এ লাগবে
            success_url: `${process.env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${process.env.CLIENT_URL}/payment/cancel`,
        });

        res.status(200).json({ success: true, url: session.url });
    } catch (error) {
        next(error);
    }
};
export const getMySubscription = async (req, res, next) => {
    try {
        const db = await connectDB();
        const vendor = await db.collection("user").findOne(
            { _id: new ObjectId(req.user.sub) },
            { projection: { subscriptionPlan: 1, subscriptionExpiresAt: 1 } }
        );

        const isPremium =
            vendor?.subscriptionPlan === "premium" &&
            vendor?.subscriptionExpiresAt &&
            new Date(vendor.subscriptionExpiresAt) > new Date();

        res.status(200).json({
            success: true,
            plan: isPremium ? "premium" : "free",
            expiresAt: vendor?.subscriptionExpiresAt || null,
        });
    } catch (error) {
        next(error);
    }
};