
const errorHandler = (error, req, res, next) => {
    console.error("Backend Error:", error.message);

    // Multer file size error
    if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
            success: false,
            message: "Image size must not exceed 5MB.",
        });
    }

    // Invalid image format
    if (error.message === "Only JPG, PNG and WEBP images are allowed!") {
        return res.status(400).json({
            success: false,
            message: error.message,
        });
    }

    // Unexpected server error
    return res.status(500).json({
        success: false,
        message: "Internal Server Error.",
    });
};

export default errorHandler;
