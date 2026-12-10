
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";

const getCustomerId = (req) => req.user?.sub;

// 1. Create Address
export const createAddress = async (req, res) => {
    try {
        const customerId = getCustomerId(req);

        const {
            fullName,
            phone,
            label,
            address,
            area,
            city,
            postalCode,
        } = req.body;

        if (
            !fullName?.trim() ||
            !phone?.trim() ||
            !address?.trim() ||
            !area?.trim() ||
            !city?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required address details.",
            });
        }

        if (!/^[0-9+\-\s()]{7,20}$/.test(phone.trim())) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid phone number.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("addresses");

        const totalAddresses = await collection.countDocuments({
            customerId,
        });

        if (totalAddresses >= 10) {
            return res.status(400).json({
                success: false,
                message: "You can save up to 10 addresses only.",
            });
        }

        const now = new Date();

        const addressData = {
            customerId,
            fullName: fullName.trim(),
            phone: phone.trim(),
            label: typeof label === "string" && label.trim()
                ? label.trim()
                : "Home",
            address: address.trim(),
            area: area.trim(),
            city: city.trim(),
            postalCode: typeof postalCode === "string"
                ? postalCode.trim()
                : "",
            isDefault: totalAddresses === 0,
            createdAt: now,
            updatedAt: now,
        };

        const result = await collection.insertOne(addressData);

        return res.status(201).json({
            success: true,
            message: "Address added successfully.",
            data: {
                _id: result.insertedId,
                ...addressData,
            },
        });

    } catch (error) {
        console.error("Create Address Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to add address.",
        });
    }
};


// 2. Get Customer Addresses
export const getMyAddresses = async (req, res) => {
    try {
        const customerId = getCustomerId(req);

        const db = await connectDB();

        const addresses = await db.collection("addresses")
            .find({ customerId })
            .sort({ isDefault: -1, createdAt: -1 })
            .toArray();

        return res.status(200).json({
            success: true,
            message: "Addresses retrieved successfully.",
            data: addresses,
        });

    } catch (error) {
        console.error("Get Addresses Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve addresses.",
        });
    }
};


// 3. Update Address
export const updateAddress = async (req, res) => {
    try {
        const customerId = getCustomerId(req);
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID.",
            });
        }

        const {
            fullName,
            phone,
            label,
            address,
            area,
            city,
            postalCode,
        } = req.body;

        if (
            !fullName?.trim() ||
            !phone?.trim() ||
            !address?.trim() ||
            !area?.trim() ||
            !city?.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide all required address details.",
            });
        }

        if (!/^[0-9+\-\s()]{7,20}$/.test(phone.trim())) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid phone number.",
            });
        }

        const db = await connectDB();

        const result = await db.collection("addresses").updateOne(
            {
                _id: new ObjectId(id),
                customerId,
            },
            {
                $set: {
                    fullName: fullName.trim(),
                    phone: phone.trim(),
                    label: typeof label === "string" && label.trim()
                        ? label.trim()
                        : "Home",
                    address: address.trim(),
                    area: area.trim(),
                    city: city.trim(),
                    postalCode: typeof postalCode === "string"
                        ? postalCode.trim()
                        : "",
                    updatedAt: new Date(),
                },
            }
        );

        if (result.matchedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "Address not found.",
            });
        }

        const updatedAddress = await db.collection("addresses").findOne({
            _id: new ObjectId(id),
            customerId,
        });

        return res.status(200).json({
            success: true,
            message: "Address updated successfully.",
            data: updatedAddress,
        });

    } catch (error) {
        console.error("Update Address Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update address.",
        });
    }
};


// 4. Delete Address
export const deleteAddress = async (req, res) => {
    try {
        const customerId = getCustomerId(req);
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("addresses");

        const address = await collection.findOne({
            _id: new ObjectId(id),
            customerId,
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found.",
            });
        }

        await collection.deleteOne({
            _id: new ObjectId(id),
            customerId,
        });

        // Assign another address as default if needed
        if (address.isDefault) {
            const nextAddress = await collection.findOne(
                { customerId },
                { sort: { createdAt: -1 } }
            );

            if (nextAddress) {
                await collection.updateOne(
                    { _id: nextAddress._id, customerId },
                    {
                        $set: {
                            isDefault: true,
                            updatedAt: new Date(),
                        },
                    }
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: "Address deleted successfully.",
        });

    } catch (error) {
        console.error("Delete Address Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to delete address.",
        });
    }
};


// 5. Set Default Address
export const setDefaultAddress = async (req, res) => {
    try {
        const customerId = getCustomerId(req);
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid address ID.",
            });
        }

        const db = await connectDB();
        const collection = db.collection("addresses");

        const address = await collection.findOne({
            _id: new ObjectId(id),
            customerId,
        });

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Address not found.",
            });
        }

        const now = new Date();

        await collection.updateMany(
            { customerId },
            {
                $set: {
                    isDefault: false,
                    updatedAt: now,
                },
            }
        );

        await collection.updateOne(
            {
                _id: new ObjectId(id),
                customerId,
            },
            {
                $set: {
                    isDefault: true,
                    updatedAt: now,
                },
            }
        );

        return res.status(200).json({
            success: true,
            message: "Default address updated successfully.",
        });

    } catch (error) {
        console.error("Set Default Address Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to set default address.",
        });
    }
};
