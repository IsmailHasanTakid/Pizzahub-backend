import "dotenv/config";
import connectDB from "../config/db.js";

const email = process.argv[2]?.trim().toLowerCase();

if (!email) {
    console.error("Usage: node scripts/makeAdmin.js admin@example.com");
    process.exit(1);
}

const db = await connectDB();

const result = await db.collection("user").updateOne(
    { email },
    { $set: { role: "admin", isBlocked: false, updatedAt: new Date() } }
);

console.log(
    result.matchedCount
        ? `${email} is now an admin.`
        : "No user found with this email. Sign up first."
);

process.exit(0);