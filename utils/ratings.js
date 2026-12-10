export const getRatingsMap = async (db, menuItemIds) => {
    if (menuItemIds.length === 0) return new Map();

    const rows = await db.collection("reviews").aggregate([
        { $match: { menuItemId: { $in: menuItemIds } } },
        {
            $group: {
                _id: "$menuItemId",
                average: { $avg: "$rating" },
                count: { $sum: 1 },
            },
        },
    ]).toArray();

    return new Map(
        rows.map((r) => [
            String(r._id),
            { average: Number(r.average.toFixed(1)), count: r.count },
        ])
    );
};