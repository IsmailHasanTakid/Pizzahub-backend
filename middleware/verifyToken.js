
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";

import connectDB from "../config/db.js";

const JWKS = createRemoteJWKSet(
    new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
);

const verifyToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized: Token missing",
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        // Step 1: Verify JWT
        const { payload } = await jwtVerify(token, JWKS, {
            issuer: process.env.CLIENT_URL,
        });

        // Step 2: Validate user ID
        if (
            typeof payload.sub !== "string" ||
            !/^[0-9a-fA-F]{24}$/.test(payload.sub)
        ) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized: Invalid user identity",
            });
        }

        // Step 3: Get current user from database
        const db = await connectDB();

        const user = await db.collection("user").findOne(
            {
                _id: new ObjectId(payload.sub),
            },
            {
                projection: {
                    role: 1,
                    isBlocked: 1,
                    email: 1,
                },
            }
        );

        // Step 4: Check whether user exists
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized: User not found",
            });
        }

        // Step 5: Check current account status
        if (user.isBlocked === true) {
            return res.status(403).json({
                success: false,
                message: "Your account has been blocked.",
            });
        }

        // Step 6: Attach current database information
        req.user = {
            ...payload,
            role: user.role,
            isBlocked: user.isBlocked === true,
            email: user.email,
        };

        next();

    } catch (error) {
        console.error("Authentication Error:", error.message);

        if (
            error.code === "ERR_JWT_EXPIRED" ||
            error.code === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED" ||
            error.code === "ERR_JWT_CLAIM_VALIDATION_FAILED" ||
            error.code === "ERR_JWS_INVALID"
        ) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized: Invalid or expired token",
            });
        }

        return res.status(500).json({
            success: false,
            message: "Authentication verification failed.",
        });
    }
};

export default verifyToken;
