
import { MongoClient } from "mongodb";
import "dotenv/config";

// MongoDB Client
const client = new MongoClient(process.env.MONGODB_URL);

// Database Connection
let db;

const connectDB = async () => {
    try {
        if (db) {
            return db;
        }

        await client.connect();

        db = client.db("pizzahub");

        console.log("MongoDB Connected Successfully!");

        return db;
    } catch (error) {
        console.error("MongoDB Connection Failed:", error);
        throw error;
    }
};

export default connectDB;
