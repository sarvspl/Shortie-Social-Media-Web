const User = require("../models/user.model");

const generateUniqueId = async (customPrefix = null) => {
  const digits = "0123456789";
  const rawPrefix = customPrefix !== null ? String(customPrefix) : String(global.settingJSON?.uniqueIdPrefix || "");
  const cleanPrefix = rawPrefix.replace(/\D/g, "").slice(0, 6);
  const configuredLen = Number(global.settingJSON?.uniqueIdLength) || 8;
  const totalLength = Math.max(6, Math.min(12, Math.max(configuredLen, cleanPrefix.length + 2)));

  let uniqueId = "";
  let idExists = true;
  let attempts = 0;

  while (idExists) {
    attempts++;
    const randomLen = Math.max(1, totalLength - cleanPrefix.length);
    let suffix = "";
    for (let i = 0; i < randomLen; i++) {
      suffix += digits[Math.floor(Math.random() * digits.length)];
    }
    uniqueId = `${cleanPrefix}${suffix}`;

    const existingDoc = await User.findOne({ uniqueId }).select("_id").lean();
    if (!existingDoc) {
      idExists = false;
    } else if (attempts > 30) {
      // Expand by 1 digit if prefix space gets crowded
      uniqueId = `${cleanPrefix}${Date.now().toString().slice(-6)}`;
      const fallbackCheck = await User.findOne({ uniqueId }).select("_id").lean();
      if (!fallbackCheck) idExists = false;
    }
  }

  return uniqueId;
};

module.exports = { generateUniqueId };
