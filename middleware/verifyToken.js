
import { createRemoteJWKSet, jwtVerify } from "jose";

// Better Auth JWKS endpoint
const JWKS = createRemoteJWKSet(
    new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
);

// Verify JWT Token
const verifyToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    // Check Token
    if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized: Token missing",
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        // Verify JWT Signature and Expiration

        const { payload } = await jwtVerify(token, JWKS, {
            issuer: process.env.CLIENT_URL,
        });

        // Check whether the user is blocked
        if (payload.isBlocked === true) {
            return res.status(403).json({
                success: false,
                message: "Your account has been blocked.",
            });
        }

        req.user = payload;
        next();


    } catch (error) {
        console.error("JWT Verification Failed:", error.message);

        return res.status(401).json({
            success: false,
            message: "Unauthorized: Invalid or expired token",
        });
    }
};

export default verifyToken;
