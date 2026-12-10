import { ObjectId } from "mongodb";

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

export const getUsersMap = async (db, ids, projection) => {
    const objectIds = [...new Set(ids.filter(Boolean).map(String))]
        .filter((id) => OBJECT_ID.test(id))
        .map((id) => new ObjectId(id));

    if (objectIds.length === 0) return new Map();

    const users = await db.collection("user")
        .find({ _id: { $in: objectIds } })
        .project(projection)
        .toArray();

    return new Map(users.map((u) => [String(u._id), u]));
};