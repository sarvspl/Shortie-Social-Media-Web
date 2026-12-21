const DailyTask = require("../../models/dailyTask.model");
const User = require("../../models/user.model");

exports.getClientList = async (req, res) => {
  try {
    const userId = req.query.userId;
    const [items, user] = await Promise.all([
      DailyTask.find({ isActive: true }).sort({ createdAt: 1 }).lean(),
      userId ? User.findById(userId).select("coin").lean() : Promise.resolve(null),
    ]);

    const tasks = items.filter((i) => i.section === "task");
    const inaamItems = items.filter((i) => i.section === "inaam");
    const noticeDoc = inaamItems.find((i) => i.noticeText && i.noticeText.trim().length > 0);

    return res.status(200).json({
      status: true,
      message: "Retrieved tasks & inaam ghar.",
      tasks,
      inaamItems,
      inaamNotice: noticeDoc ? noticeDoc.noticeText : "",
      userCoins: user ? Number(user.coin || 0) : 0,
    });
  } catch (error) {
    console.error("client dailyTask getClientList error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

exports.exchangeInaam = async (req, res) => {
  try {
    const { userId, itemId } = req.body;
    if (!userId || !itemId) {
      return res.status(200).json({ status: false, message: "userId and itemId are required." });
    }
    const [user, item] = await Promise.all([
      User.findById(userId),
      DailyTask.findById(itemId).lean(),
    ]);
    if (!user) return res.status(200).json({ status: false, message: "User not found." });
    if (!item || !item.isActive || item.section !== "inaam") {
      return res.status(200).json({ status: false, message: "Reward item not found." });
    }
    const cost = Number(item.points || 0);
    if (Number(user.coin || 0) < cost) {
      return res.status(200).json({ status: false, message: "Insufficient points/coins for exchange." });
    }
    user.coin = Number(user.coin || 0) - cost;
    await user.save();

    return res.status(200).json({
      status: true,
      message: `Exchanged ${item.title} successfully!`,
      remainingCoins: user.coin,
    });
  } catch (error) {
    console.error("client dailyTask exchangeInaam error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};
