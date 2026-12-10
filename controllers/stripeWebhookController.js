import { ObjectId } from "mongodb";
import { stripe } from "../utils/stripe.js";
import connectDB from "../config/db.js";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

export const stripeWebhook = async (req, res) => {
    let event;

    try {
        event = stripe.webhooks.constructEvent(
            req.body,
            req.headers["stripe-signature"],
            process.env.STRIPE_WEBHOOK_SECRET
        );
    } catch (error) {
        return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    try {
        const session = event.data.object;
        const vendorId = session.metadata?.vendorId;
        const db = await connectDB();
        const transactions = db.collection("transactions");

        const validVendor = typeof vendorId === "string" && OBJECT_ID.test(vendorId);

        // Payment successful
        if (
            ["checkout.session.completed", "checkout.session.async_payment_succeeded"]
                .includes(event.type) &&
            session.payment_status === "paid" &&
            validVendor
        ) {
            const vendor = await db.collection("user").findOne(
                { _id: new ObjectId(vendorId), role: "vendor" },
                { projection: { _id: 1 } }
            );

            if (vendor) {
                const paidAt = new Date(session.created * 1000);

                await transactions.updateOne(
                    { stripeSessionId: session.id },
                    {
                        $set: {
                            status: "paid",
                            amount: session.amount_total / 100,
                            currency: session.currency,
                            stripeSubscriptionId: session.subscription || null,
                        },
                        $setOnInsert: {
                            vendorId,
                            plan: "premium",
                            stripeSessionId: session.id,
                            createdAt: paidAt,
                        },
                    },
                    { upsert: true }
                );

                // Idempotent: same event always gives the same expiry date
                await db.collection("user").updateOne(
                    { _id: new ObjectId(vendorId) },
                    {
                        $set: {
                            subscriptionPlan: "premium",
                            subscriptionExpiresAt: new Date(paidAt.getTime() + THIRTY_DAYS),
                            updatedAt: new Date(),
                        },
                    }
                );
            }
        }

        // Payment failed or checkout expired
        if (
            ["checkout.session.expired", "checkout.session.async_payment_failed"]
                .includes(event.type) &&
            validVendor
        ) {
            // $setOnInsert only: never overwrites an existing paid record
            await transactions.updateOne(
                { stripeSessionId: session.id },
                {
                    $setOnInsert: {
                        vendorId,
                        plan: "premium",
                        amount: (session.amount_total || 0) / 100,
                        currency: session.currency,
                        stripeSessionId: session.id,
                        stripeSubscriptionId: null,
                        status: "failed",
                        createdAt: new Date(),
                    },
                },
                { upsert: true }
            );
        }

        return res.status(200).json({ received: true });
    } catch (error) {
        console.error("Webhook Processing Error:", error);
        return res.status(500).json({ received: false });
    }
};