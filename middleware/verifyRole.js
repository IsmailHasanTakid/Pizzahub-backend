
const verifyRole = (...allowedRoles) => {
    return (req, res, next) => {

        // Check User Role
        const userRole = req.user?.role;

        if (!userRole || !allowedRoles.includes(userRole)) {
            return res.status(403).json({
                success: false,
                message: "Forbidden: You do not have permission",
            });
        }

        next();
    };
};

export default verifyRole;
