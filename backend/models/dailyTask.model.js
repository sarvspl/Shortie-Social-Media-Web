const mongoose = require("mongoose");

const dailyTaskSchema = new mongoose.Schema(
  {
    section: { type: String, enum: ["task", "inaam"], default: "task" },
    title: { type: String, default: "", trim: true },
    subtitle: { type: String, default: "", trim: true },
    points: { type: Number, default: 0 },
    targetCount: { type: Number, default: 1 },
    icon: { type: String, default: "", trim: true },
    buttonText: { type: String, default: "Play", trim: true },
    noticeText: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

dailyTaskSchema.index({ section: 1, createdAt: 1 });

module.exports = mongoose.model("DailyTask", dailyTaskSchema);
