const Gift = require("../../models/gift.model");
const History = require("../../models/history.model");

//deleteFromStorage
const { deleteFromStorage } = require("../../util/storageHelper");

//create gift
exports.createGift = async (req, res, next) => {
  try {
    if (!req?.body?.type) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      if (req?.body?.svgaImage) {
        await deleteFromStorage(req?.body?.svgaImage);
      }

      return res.status(200).json({ status: false, message: "Oops ! Invalid details." });
    }

    const gift = new Gift();

    gift.coin = req?.body?.coin;
    gift.type = req?.body?.type;
    if (req?.body?.name !== undefined) gift.name = String(req.body.name).trim();
    if (req?.body?.category !== undefined) gift.category = String(req.body.category).trim();
    gift.image = req?.body?.image ? req?.body?.image : gift.image;
    gift.svgaImage = req?.body?.type == 3 ? (req?.body?.svgaImage ? req?.body?.svgaImage : "") : "";
    await gift.save();

    return res.status(200).json({ status: true, message: "Gift has been created by the admin.", data: gift });
  } catch (error) {
    if (req?.body?.image) {
      await deleteFromStorage(req?.body?.image);
    }

    if (req?.body?.svgaImage) {
      await deleteFromStorage(req?.body?.svgaImage);
    }

    console.log(error);
    return res.status(200).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

//update gift
exports.updateGift = async (req, res, next) => {
  try {
    if (!req.query.giftId) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      if (req?.body?.svgaImage) {
        await deleteFromStorage(req?.body?.svgaImage);
      }

      return res.status(200).json({ status: false, message: "giftId must be required." });
    }

    const gift = await Gift.findById(req.query.giftId);
    if (!gift) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      if (req?.body?.svgaImage) {
        await deleteFromStorage(req?.body?.svgaImage);
      }

      return res.status(200).json({ status: false, message: "gift does not found." });
    }

    gift.type = req.body.type ? req.body.type : gift.type;
    gift.coin = req?.body?.coin ? req?.body?.coin : gift.coin;
    if (req?.body?.name !== undefined) gift.name = String(req.body.name).trim();
    if (req?.body?.category !== undefined) gift.category = String(req.body.category).trim();

    if (req?.body?.image) {
      await deleteFromStorage(gift.image);

      gift.image = req?.body?.image ? req?.body?.image : gift.image;
    }

    if (req?.body?.svgaImage) {
      await deleteFromStorage(gift.svgaImage);

      gift.svgaImage = req?.body?.svgaImage ? req?.body?.svgaImage : gift.svgaImage;
    }

    await gift.save();

    return res.status(200).json({ status: true, message: "Gift has been updated by the admin.", data: gift });
  } catch (error) {
    if (req?.body?.image) {
      await deleteFromStorage(req?.body?.image);
    }

    if (req?.body?.svgaImage) {
      await deleteFromStorage(req?.body?.svgaImage);
    }

    console.log(error);
    return res.status(200).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

const resolveGiftMeta = (gift) => {
  const coin = Number(gift.coin || 0);
  const rawName = typeof gift.name === "string" ? gift.name.trim() : "";
  const isCleanAsciiName = rawName.length > 0 && /^[\x20-\x7E]+$/.test(rawName);

  const coinNameMap = {
    1: "Star Wings",
    2: "Lucky Stars",
    3: "Crown Spark",
    4: "Space UFO",
    5: "Shooting Star",
    10: "Rose Bouquet",
    20: "Love Hearts",
    50: "Golden Mic",
    100: "Party Popper",
    500: "Diamond Ring",
    750: "Royal Knight",
    1000: "Fireworks",
    1500: "Party Toast",
    2000: "Golden Trophy",
    2500: "Sports Car",
    3000: "Treasure Box",
    4000: "Sky Drone",
    5000: "Neon Palace",
    7500: "Private Island",
    10000: "Royal Yacht",
  };

  let resolvedName = isCleanAsciiName ? rawName : coinNameMap[coin];
  if (!resolvedName) {
    const rawFile = (gift.image || "").split("/").pop().split("?")[0];
    const base = rawFile.includes(".") ? rawFile.substring(0, rawFile.lastIndexOf(".")) : rawFile;
    const cleaned = base.replace(/[_-]+/g, " ").trim();
    if (
      cleaned &&
      /^[\x20-\x7E]+$/.test(cleaned) &&
      !/^photo\s+\d+/i.test(cleaned) &&
      !/^svga\s+capture/i.test(cleaned) &&
      !/^\d+$/.test(cleaned)
    ) {
      resolvedName = cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
    } else {
      resolvedName = coin > 0 ? `Gift ${coin}` : "Special Gift";
    }
  }

  let resolvedCategory = typeof gift.category === "string" ? gift.category.trim() : "";
  if (!resolvedCategory || resolvedCategory.toLowerCase() === "lucky") {
    if (Number(gift.type) === 3) resolvedCategory = "3D";
    else if (coin >= 500) resolvedCategory = "Luxury";
    else resolvedCategory = "Popular";
  }

  return {
    ...gift,
    name: resolvedName,
    category: resolvedCategory,
  };
};

//get all gifts
exports.getGifts = async (req, res, next) => {
  try {
    const gift = await Gift.find().sort({ createdAt: -1 }).lean();

    return res.status(200).json({
      status: true,
      message: "Retrive gifts for the admin.",
      data: gift.map(resolveGiftMeta),
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

//delete gift
exports.deleteGift = async (req, res, next) => {
  try {
    if (!req.query.giftId) {
      return res.status(200).json({ status: false, message: "giftId must be required." });
    }

    const gift = await Gift.findById(req.query.giftId);
    if (!gift) {
      return res.status(200).json({ status: false, message: "gift does not found." });
    }

    if (gift?.image) {
      await deleteFromStorage(gift?.image);
    }

    if (gift?.svgaImage) {
      await deleteFromStorage(gift?.svgaImage);
    }

    await History.deleteMany({ giftId: gift._id });
    await gift.deleteOne();

    res.status(200).json({ status: true, message: "Gift has been deleted by the admin." });
  } catch (error) {
    return res.status(200).json({ status: false, message: error.message || "Internal Server Error" });
  }
};
