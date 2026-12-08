
const uploadToImgBB = async (imageBuffer) => {
    try {
        const apiKey = process.env.IMGBB_API_KEY;

        if (!apiKey) {
            throw new Error("ImgBB API key is missing.");
        }

        const formData = new URLSearchParams();

        formData.append("key", apiKey);
        formData.append("image", imageBuffer.toString("base64"));

        const response = await fetch("https://api.imgbb.com/1/upload", {
            method: "POST",
            body: formData,
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.error?.message || "Image upload failed."
            );
        }

        return result.data.url;

    } catch (error) {
        console.error("ImgBB Upload Error:", error);
        throw error;
    }
};

export default uploadToImgBB;
