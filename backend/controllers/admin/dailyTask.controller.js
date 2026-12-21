const DailyTask = require("../../models/dailyTask.model");

exports.listAll = async (req, res) => {
  try {
    const items = await DailyTask.find().sort({ section: 1, createdAt: 1 }).lean();
    return res.status(200).json({ status: true, message: "Retrieved daily tasks & inaam ghar.", data: items });
  } catch (error) {
    console.error("admin dailyTask listAll error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

exports.createItem = async (req, res) => {
  try {
    const section = req.body.section === "inaam" ? "inaam" : "task";
    const title = String(req.body.title || "").trim();
    if (!title && !req.body.noticeText) {
      return res.status(200).json({ status: false, message: "Title is required." });
    }
    const item = await DailyTask.create({
      section,
      title,
      subtitle: String(req.body.subtitle || "").trim(),
      points: Number(req.body.points || 0),
      targetCount: Math.max(1, Number(req.body.targetCount || 1)),
      icon: String(req.body.icon || "").trim(),
      buttonText: String(req.body.buttonText || (section === "inaam" ? "Exchange" : "Play")).trim(),
      noticeText: String(req.body.noticeText || "").trim(),
      isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
    });
    return res.status(200).json({ status: true, message: "Item created successfully.", data: item });
  } catch (error) {
    console.error("admin dailyTask createItem error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

exports.updateItem = async (req, res) => {
  try {
    const id = req.query.id || req.body.id;
    if (!id) return res.status(200).json({ status: false, message: "id is required." });
    const item = await DailyTask.findById(id);
    if (!item) return res.status(200).json({ status: false, message: "Item not found." });

    if (req.body.section !== undefined) item.section = req.body.section === "inaam" ? "inaam" : "task";
    if (req.body.title !== undefined) item.title = String(req.body.title).trim();
    if (req.body.subtitle !== undefined) item.subtitle = String(req.body.subtitle).trim();
    if (req.body.points !== undefined) item.points = Number(req.body.points || 0);
    if (req.body.targetCount !== undefined) item.targetCount = Math.max(1, Number(req.body.targetCount || 1));
    if (req.body.icon !== undefined) item.icon = String(req.body.icon).trim();
    if (req.body.buttonText !== undefined) item.buttonText = String(req.body.buttonText).trim();
    if (req.body.noticeText !== undefined) item.noticeText = String(req.body.noticeText).trim();
    if (req.body.isActive !== undefined) item.isActive = Boolean(req.body.isActive);

    await item.save();
    return res.status(200).json({ status: true, message: "Item updated successfully.", data: item });
  } catch (error) {
    console.error("admin dailyTask updateItem error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

exports.toggleItem = async (req, res) => {
  try {
    const id = req.query.id;
    if (!id) return res.status(200).json({ status: false, message: "id is required." });
    const item = await DailyTask.findById(id);
    if (!item) return res.status(200).json({ status: false, message: "Item not found." });
    item.isActive = !item.isActive;
    await item.save();
    return res.status(200).json({ status: true, message: "Status updated.", data: item });
  } catch (error) {
    console.error("admin dailyTask toggleItem error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

exports.deleteItem = async (req, res) => {
  try {
    const id = req.query.id;
    if (!id) return res.status(200).json({ status: false, message: "id is required." });
    await DailyTask.findByIdAndDelete(id);
    return res.status(200).json({ status: true, message: "Item deleted successfully." });
  } catch (error) {
    console.error("admin dailyTask deleteItem error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};
