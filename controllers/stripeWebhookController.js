import { ObjectId } from "mongodb";
import { stripe } from "../utils/stripe.js";
import connectDB from "../config/db.js";

export const stripeWebhook = async (req, res) => {
    let event;

    try {
        event = stripe.webhooks.constructEvent(
            req.body, // raw body
            req.headers["stripe-signature"],
            process.env.STRIPE_WEBHOOK_SECRET
        );
    } catch (error) {
        return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    try {
        if (event.type === "checkout.session.completed") {
            const s = event.data.object;

            if (s.payment_status === "paid") {
                const db = await connectDB();
                const transactions = db.collection("transactions");
                const users = db.collection("user");

                const already = await transactions.findOne({
                    stripeSessionId: s.id,
                });

                if (!already) {
                    await transactions.insertOne({
                        vendorId: new ObjectId(s.metadata.vendorId),
                        plan: "premium",
                        amount: s.amount_total / 100,
                        currency: s.currency,
                        stripeSessionId: s.id,
                        stripeSubscriptionId: null,
                        status: "paid",
                        createdAt: new Date(),
                    });

                    await users.updateOne(
                        { _id: new ObjectId(s.metadata.vendorId) },
                        {
                            $set: {
                                subscriptionPlan: "premium",
                                subscriptionExpiresAt: new Date(
                                    Date.now() + 30 * 24 * 60 * 60 * 1000
                                ),
                            },
                        }
                    );
                }
            }
        }

        res.status(200).json({ received: true });
    } catch (error) {
        console.error("Webhook Processing Error:", error);
        res.status(500).json({ received: false });
    }
};