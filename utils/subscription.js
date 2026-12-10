import { ObjectId } from "mongodb";

export const isPremiumVendor = async (db, vendorId) => {
    const vendor = await db.collection("user").findOne(
        { _id: new ObjectId(vendorId) },
        { projection: { subscriptionPlan: 1, subscriptionExpiresAt: 1 } }
    );

    return Boolean(
        vendor &&
        vendor.subscriptionPlan === "premium" &&
        vendor.subscriptionExpiresAt &&
        new Date(vendor.subscriptionExpiresAt) > new Date()
    );
};