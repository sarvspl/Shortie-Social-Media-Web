const LiveUser = require("../../models/liveUser.model");

//import model
const User = require("../../models/user.model");
const LiveHistory = require("../../models/liveHistory.model");
const History = require("../../models/history.model");
const Livevideo = require("../../models/livevideo.model");
const FollowerFollowing = require("../../models/followerFollowing.model");
const Notification = require("../../models/notification.model");

//private key
const admin = require("../../util/privateKey");

//momemt
const moment = require("moment-timezone");

//mongoose
const mongoose = require("mongoose");

//agora token
const { getAgoraCredentials, generateRtcToken, RtcRole } = require("../../util/agoraToken");

const liveUserFunction = async (liveUser, data) => {
  liveUser.name = data.name;
  liveUser.userName = data.userName;
  liveUser.image = data.image;
  liveUser.isProfileImageBanned = data.isProfileImageBanned;
  liveUser.countryFlagImage = data.countryFlagImage;
  liveUser.country = data.country;
  liveUser.isVerified = data.isVerified;
  liveUser.isFake = data.isFake;
  liveUser.userId = data._id;

  await liveUser.save();
  return liveUser;
};

//live the user
exports.liveUser = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be requried." });
    }

    const userId = new mongoose.Types.ObjectId(req.query.userId);

    const [existUser, existLiveUser] = await Promise.all([User.findOne({ _id: userId }), LiveUser.findOne({ userId: userId })]);

    if (!existUser) {
      return res.status(200).json({ status: false, message: "user does not found." });
    }

    if (existUser.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    if (existLiveUser) {
      console.log("delete existLiveUser");
      await LiveUser.deleteOne({ userId: existUser._id });
    }

    const liveHistory = new LiveHistory();
    liveHistory.userId = existUser._id;
    liveHistory.startTime = moment().tz("Asia/Kolkata").format();

    existUser.isLive = true;
    existUser.liveHistoryId = liveHistory._id;

    let liveUserData;
    const liveUser = new LiveUser();
    liveUser.liveHistoryId = liveHistory._id;
    liveUser.isAudioLive = req.query.isAudioLive === "true" || req.body?.isAudioLive === true;

    try {
      const { appId } = getAgoraCredentials();
      const agoraChannel = liveHistory._id.toString();
      const rtcToken = generateRtcToken({
        channelName: agoraChannel,
        uid: 0,
        userAccount: existUser._id.toString(),
        role: RtcRole.PUBLISHER,
      });
      liveUser.agoraToken = rtcToken;
      liveUser.agoraAppId = appId;
    } catch (agoraErr) {
      console.warn("Agora token generation failed in liveUser:", agoraErr.message);
    }

    liveUserData = await liveUserFunction(liveUser, existUser);

    await Promise.all([liveHistory?.save(), existUser?.save()]);

    res.status(200).json({
      status: true,
      message: "User is live Successfully.",
      data: liveUser,
    });

    // 1. Find all followers of the host
    const followerIds = await FollowerFollowing.find({ toUserId: existUser._id }).distinct("fromUserId");

    // 2. Create in-app notifications for followers
    if (followerIds.length > 0) {
      const nowStr = moment().tz("Asia/Kolkata").format("DD/MM/YYYY, hh:mm:ss A");
      const inAppNotifications = followerIds.map((fId) => ({
        userId: fId,
        otherUserId: existUser._id,
        title: `${existUser?.name || "Someone"} is live now! 🚀✨`,
        message: "📺 Tap to join the live stream and catch the action! 👉🎥👀",
        image: existUser?.image || "",
        date: nowStr,
      }));
      Notification.insertMany(inAppNotifications).catch((err) => console.warn("Failed creating follower in-app notifications:", err.message));
    }

    // 3. Find target users for push notification: strictly followers of the host
    if (followerIds.length > 0) {
      const targetUsers = await User.find({
        _id: { $in: followerIds, $ne: existUser._id },
        isBlock: false,
      }).select("fcmToken _id").limit(500).lean();

      const rawTokens = targetUsers.map((u) => u.fcmToken).filter(Boolean);
      const hostFcmToken = (existUser.fcmToken || "").trim();

      const tokens = [...new Set(rawTokens.filter(
        (t) => typeof t === "string" && t.trim().length > 20 && !t.startsWith("dummy") && !t.startsWith("connect_default") && !t.startsWith("token_") && t.trim() !== hostFcmToken
      ))];

      console.log(`[Live Notification] Sending to ${tokens.length} followers for host ${existUser?.name}`);

      if (tokens.length !== 0) {
        try {
          const adminInstance = await admin;
          // Batch in chunks of 500 (Firebase multicast limit)
          for (let i = 0; i < tokens.length; i += 500) {
            const batch = tokens.slice(i, i + 500);
            const payload = {
              tokens: batch,
              notification: {
                title: `${existUser?.name || "Someone"} is live now! 🚀✨`,
                body: "📺 Tap to join the live stream and catch the action! 👉🎥👀",
                image: existUser?.image || undefined,
              },
              data: {
                type: "LIVE",
                userId: existUser._id ? existUser._id.toString() : "",
                liveHistoryId: liveHistory._id ? liveHistory._id.toString() : "",
                liveUserObjId: liveUser._id ? liveUser._id.toString() : "",
                name: existUser?.name || "",
                image: existUser?.image || "",
              },
              android: {
                priority: "high",
                notification: {
                  channelId: "high_importance_channel",
                  priority: "high",
                  defaultSound: true,
                  defaultVibrateTimings: true,
                },
              },
            };

            adminInstance
              .messaging()
              .sendEachForMulticast(payload)
              .then((response) => {
                console.log(`Live notifications sent: ${response.successCount} success, ${response.failureCount} failed`);
              })
              .catch((error) => {
                console.error("Error sending live multicast notification:", error);
              });
          }
        } catch (notifyErr) {
          console.warn("Live notification setup error:", notifyErr.message);
        }
      }
    }

    if (global.io) {
      global.io.emit("liveUserStarted", {
        userId: existUser._id ? existUser._id.toString() : "",
        name: existUser?.name || "",
        image: existUser?.image || "",
        liveHistoryId: liveHistory._id ? liveHistory._id.toString() : "",
        liveUserObjId: liveUser._id ? liveUser._id.toString() : "",
      });
    }
  } catch (error) {
    console.log(error);
    if (!res.headersSent) {
      return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
    }
  }
};

//get live user list
exports.getliveUserList = async (req, res) => {
  try {
    const start = req.query.start ? parseInt(req.query.start) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;

    if (!settingJSON) {
      return res.status(200).json({ status: false, message: "Setting does not found." });
    }

    const userId = req.query.userId ? new mongoose.Types.ObjectId(req.query.userId) : null;

    if (settingJSON.isFakeData) {
      console.log("fake data on");

      const [livevideo, realLive] = await Promise.all([
        Livevideo.aggregate([
          {
            $match: {
              isLive: true,
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "userId",
              foreignField: "_id",
              pipeline: [
                {
                  $project: {
                    _id: 1,
                    name: 1,
                    userName: 1,
                    image: 1,
                    countryFlagImage: 1,
                    isProfileImageBanned: 1,
                    isVerified: 1,
                    isFake: 1,
                  }
                }
              ],
              as: "user",
            },
          },
          {
            $unwind: {
              path: "$user",
              preserveNullAndEmptyArrays: false,
            },
          },
          {
            $addFields: {
              view: {
                $floor: {
                  $add: [
                    1,
                    {
                      $multiply: [50, { $rand: {} }],
                    },
                  ],
                },
              },
              liveHistoryId: null,
              liveUserObjId: null,
              isFollow: true,
              isPkMode: true,
              host2Name: "",
              host2Image: "",
              host2isProfileImageBanned: false,
            },
          },
          {
            $project: {
              _id: 0,
              userId: "$user._id",
              name: "$user.name",
              userName: "$user.userName",
              image: "$user.image",
              countryFlagImage: "$user.countryFlagImage",
              isProfileImageBanned: "$user.isProfileImageBanned",
              isVerified: "$user.isVerified",
              isFake: "$user.isFake",
              videoImage: 1,
              videoUrl: 1,
              pkPreviewImages: 1,
              pkMediaSources: 1,
              liveHistoryId: 1,
              liveUserObjId: 1,
              view: 1,
              isAudioLive: { $literal: false },
              isPkMode: 1,
              host2Name: 1,
              host2Image: 1,
              host2isProfileImageBanned: 1,
            },
          },
        ]),
        User.aggregate([
          {
            $match: {
              isBlock: false,
              isLive: true,
              ...(userId ? { _id: { $ne: userId } } : {}),
            },
          },
          {
            $lookup: {
              from: "liveusers",
              localField: "_id",
              foreignField: "userId",
              pipeline: [
                {
                  $project: {
                    _id: 1,
                    liveHistoryId: 1,
                    view: 1,
                    isAudioLive: 1,
                    isPkMode: 1,
                    "pkConfig.host2Id": 1,
                    "pkConfig.host2LiveId": 1,
                    "pkConfig.host2Name": 1,
                    "pkConfig.host2Image": 1,
                    "pkConfig.host2Details.isProfileImageBanned": 1,
                  }
                }
              ],
              as: "liveUser"
            }
          },
          {
            $unwind: {
              path: "$liveUser",
              preserveNullAndEmptyArrays: false,
            }
          },
          {
            $lookup: {
              from: "livehistories",
              localField: "liveUser.liveHistoryId",
              foreignField: "_id",
              pipeline: [{ $project: { totalUser: 1 } }],
              as: "liveHistory",
            },
          },
          {
            $unwind: {
              path: "$liveHistory",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $lookup: {
              from: "liveusers",
              let: { oppId: "$liveUser.pkConfig.host2Id", isPk: "$liveUser.isPkMode" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [{ $eq: ["$$isPk", true] }, { $eq: ["$userId", "$$oppId"] }],
                    },
                  },
                },
                { $project: { view: 1, liveHistoryId: 1 } },
              ],
              as: "oppLiveUser",
            },
          },
          {
            $unwind: {
              path: "$oppLiveUser",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $lookup: {
              from: "livehistories",
              localField: "oppLiveUser.liveHistoryId",
              foreignField: "_id",
              pipeline: [{ $project: { totalUser: 1 } }],
              as: "oppLiveHistory",
            },
          },
          {
            $unwind: {
              path: "$oppLiveHistory",
              preserveNullAndEmptyArrays: true,
            },
          },
          {
            $lookup: {
              from: "liveviews",
              let: { hid: "$liveUser.liveHistoryId", hostId: "$_id" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        { $eq: ["$liveHistoryId", "$$hid"] },
                        { $ne: ["$userId", "$$hostId"] },
                      ],
                    },
                  },
                },
                { $project: { _id: 1, userId: 1 } },
              ],
              as: "activeLiveViews",
            },
          },
          {
            $lookup: {
              from: "followerfollowings",
              localField: "_id",
              foreignField: "toUserId",
              pipeline: [
                {
                  $match: {
                    fromUserId: userId,
                  },
                },
                { $limit: 1 }
              ],
              as: "isFollow",
            },
          },
          {
            $lookup: {
              from: "followerfollowings",
              localField: "_id",
              foreignField: "toUserId",
              as: "followers",
            },
          },
          {
            $addFields: {
              videoImage: "",
              videoUrl: "",
              pkPreviewImages: [],
              pkMediaSources: [],
            },
          },
          {
            $project: {
              _id: 0,
              userId: "$_id",
              name: 1,
              userName: 1,
              image: 1,
              country: 1,
              countryFlagImage: 1,
              totalFollowers: { $size: "$followers" },
              isProfileImageBanned: 1,
              isVerified: 1,
              isFake: 1,
              videoImage: 1,
              videoUrl: 1,
              pkPreviewImages: 1,
              pkMediaSources: 1,
              liveUserObjId: "$liveUser._id",
              liveHistoryId: { $cond: [{ $eq: ["$isLive", true] }, "$liveUser.liveHistoryId", null] },
              view: {
                $cond: [
                  { $eq: ["$isLive", true] },
                  {
                    $cond: [
                      { $eq: ["$liveUser.isPkMode", true] },
                      {
                        $max: [
                          { $size: { $setUnion: [{ $ifNull: ["$activeLiveViews.userId", []] }, []] } },
                          { $ifNull: ["$liveUser.view", 0] },
                          { $ifNull: ["$oppLiveUser.view", 0] },
                        ],
                      },
                      { $size: { $setUnion: [{ $ifNull: ["$activeLiveViews.userId", []] }, []] } },
                    ],
                  },
                  0,
                ],
              },
              isPkMode: "$liveUser.isPkMode",
              isAudioLive: { $ifNull: ["$liveUser.isAudioLive", false] },
              host2Id: "$liveUser.pkConfig.host2Id",
              host2LiveId: "$liveUser.pkConfig.host2LiveId",
              host2Name: "$liveUser.pkConfig.host2Name",
              host2Image: "$liveUser.pkConfig.host2Image",
              host2isProfileImageBanned: "$liveUser.pkConfig.host2Details.isProfileImageBanned",
              isFollow: { $gt: [{ $size: "$isFollow" }, 0] }
            },
          },
        ]),
      ]);

      const shuffledLiveVideo = livevideo.sort(() => Math.random() - 0.5);

      const combinedData = [...shuffledLiveVideo, ...realLive];

      const paginatedData = combinedData.slice((start - 1) * limit, start * limit);

      return res.status(200).json({
        status: true,
        message: "Retrive live user list.",
        liveUserList: paginatedData.length > 0 ? paginatedData : [],
      });
    } else {
      const data = await User.aggregate([
        {
          $match: {
            isBlock: false,
            isLive: true,
            ...(userId ? { _id: { $ne: userId } } : {}),
          },
        },
        {
          $lookup: {
            from: "liveusers",
            localField: "_id",
            foreignField: "userId",
            pipeline: [
              {
                $project: {
                  _id: 1,
                  liveHistoryId: 1,
                  view: 1,
                  isAudioLive: 1,
                  isPkMode: 1,
                  "pkConfig.host2Id": 1,
                  "pkConfig.host2LiveId": 1,
                  "pkConfig.host2Name": 1,
                  "pkConfig.host2Image": 1,
                  "pkConfig.host2Details.isProfileImageBanned": 1,
                }
              }
            ],
            as: "liveUser"
          }
        },
        {
          $unwind: {
            path: "$liveUser",
            preserveNullAndEmptyArrays: false,
          }
        },
        {
          $lookup: {
            from: "livehistories",
            localField: "liveUser.liveHistoryId",
            foreignField: "_id",
            pipeline: [{ $project: { totalUser: 1 } }],
            as: "liveHistory",
          },
        },
        {
          $unwind: {
            path: "$liveHistory",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "liveusers",
            let: { oppId: "$liveUser.pkConfig.host2Id", isPk: "$liveUser.isPkMode" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [{ $eq: ["$$isPk", true] }, { $eq: ["$userId", "$$oppId"] }],
                  },
                },
              },
              { $project: { view: 1, liveHistoryId: 1 } },
            ],
            as: "oppLiveUser",
          },
        },
        {
          $unwind: {
            path: "$oppLiveUser",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "livehistories",
            localField: "oppLiveUser.liveHistoryId",
            foreignField: "_id",
            pipeline: [{ $project: { totalUser: 1 } }],
            as: "oppLiveHistory",
          },
        },
        {
          $unwind: {
            path: "$oppLiveHistory",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $lookup: {
            from: "liveviews",
            let: { hid: "$liveUser.liveHistoryId", hostId: "$_id" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$liveHistoryId", "$$hid"] },
                      { $ne: ["$userId", "$$hostId"] },
                    ],
                  },
                },
              },
              { $project: { _id: 1, userId: 1 } },
            ],
            as: "activeLiveViews",
          },
        },
        {
          $lookup: {
            from: "followerfollowings",
            localField: "_id",
            foreignField: "toUserId",
            pipeline: [
              {
                $match: {
                  fromUserId: userId,
                },
              },
              { $limit: 1 }
            ],
            as: "isFollow",
          },
        },
        {
          $lookup: {
            from: "followerfollowings",
            localField: "_id",
            foreignField: "toUserId",
            as: "followers",
          },
        },
        {
          $addFields: {
            videoImage: "",
            videoUrl: "",
            pkPreviewImages: [],
            pkMediaSources: [],
          },
        },
        {
          $project: {
            _id: 0,
            userId: "$_id",
            name: 1,
            userName: 1,
            image: 1,
            country: 1,
            countryFlagImage: 1,
            totalFollowers: { $size: "$followers" },
            isProfileImageBanned: 1,
            isVerified: 1,
            isFake: 1,
            videoImage: 1,
            videoUrl: 1,
            pkPreviewImages: 1,
            pkMediaSources: 1,
            liveUserObjId: "$liveUser._id",
            liveHistoryId: { $cond: [{ $eq: ["$isLive", true] }, "$liveUser.liveHistoryId", null] },
            view: {
              $cond: [
                { $eq: ["$isLive", true] },
                {
                  $cond: [
                    { $eq: ["$liveUser.isPkMode", true] },
                    {
                      $max: [
                        { $size: { $setUnion: [{ $ifNull: ["$activeLiveViews.userId", []] }, []] } },
                        { $ifNull: ["$liveUser.view", 0] },
                        { $ifNull: ["$oppLiveUser.view", 0] },
                      ],
                    },
                    { $size: { $setUnion: [{ $ifNull: ["$activeLiveViews.userId", []] }, []] } },
                  ],
                },
                0,
              ],
            },
            isAudioLive: { $ifNull: ["$liveUser.isAudioLive", false] },
            isPkMode: "$liveUser.isPkMode",
            host2Id: "$liveUser.pkConfig.host2Id",
            host2LiveId: "$liveUser.pkConfig.host2LiveId",
            host2Name: "$liveUser.pkConfig.host2Name",
            host2Image: "$liveUser.pkConfig.host2Image",
            host2isProfileImageBanned: "$liveUser.pkConfig.host2Details.isProfileImageBanned",
            isFollow: { $gt: [{ $size: "$isFollow" }, 0] }
          },
        },
        { $skip: (start - 1) * limit },
        { $limit: limit },
      ]);

      return res.status(200).json({
        status: true,
        message: "Retrive live user list.",
        liveUserList: data.length > 0 ? data : [],
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get pk request
exports.fetchPkInvitations = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be needed." });
    }

    const userId = new mongoose.Types.ObjectId(req.query.userId);

    // Auto-clean stale live sessions older than 4 hours
    try {
      const staleCutoff = new Date(Date.now() - 4 * 60 * 60 * 1000);
      await LiveUser.deleteMany({ createdAt: { $lt: staleCutoff } });
    } catch (cleanupErr) {
      console.warn("PK stale cleanup warning:", cleanupErr.message);
    }

    const data = await LiveUser.aggregate([
      {
        $match: {
          isPkMode: false,
          userId: { $ne: userId },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "liveUserInfo",
        },
      },
      {
        $unwind: "$liveUserInfo",
      },
      {
        $match: {
          "liveUserInfo.isLive": true,
          "liveUserInfo.isBlock": false,
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          userName: 1,
          image: 1,
          userId: 1,
          channel: 1,
          token: 1,
          liveHistoryId: 1,
        },
      },
    ]);

    return res.status(200).json({
      status: true,
      message: "Retrive live user list.",
      liveUserList: data.length > 0 ? data : [],
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get live summary
exports.fetchLiveAnalytics = async (req, res) => {
  try {
    const { liveHistoryId } = req.query;

    if (!liveHistoryId) {
      return res.status(200).json({ status: false, message: "The 'liveHistoryId' parameter is required." });
    }

    const liveHistoryObjectId = new mongoose.Types.ObjectId(liveHistoryId);

    const liveHistory = await LiveHistory.findById(liveHistoryObjectId).populate("userId", "name userName isProfileImageBanned image isVerified uniqueId gender age countryFlagImage country").lean();

    if (!liveHistory) {
      return res.status(200).json({ status: false, message: "Live history not found." });
    }

    const responseData = {
      user: {
        name: liveHistory.userId?.name || "",
        userName: liveHistory.userId?.userName || "",
        image: liveHistory.userId?.image || "",
        isProfileImageBanned: liveHistory.userId?.isProfileImageBanned || false,
        isVerified: liveHistory.userId?.isVerified || false,
        uniqueId: liveHistory.userId?.uniqueId || "",
        gender: liveHistory.userId?.gender || "",
        age: liveHistory.userId?.age || "",
        uniqueId: liveHistory.userId?.uniqueId || "",
        countryFlagImage: liveHistory.userId?.countryFlagImage || "",
        country: liveHistory.userId?.country || "",
      },
      totalUser: liveHistory.totalUser || 0,
      totalGift: liveHistory.totalGift || 0,
      totalLiveChat: liveHistory.totalLiveChat || 0,
      liveFollowCount: liveHistory.liveFollowCount || 0,
      totalCoinsEarned: liveHistory.totalCoinsEarned || 0,
      duration: liveHistory.duration || "00:00:00",
    };

    return res.status(200).json({
      status: true,
      message: "Live summary fetched successfully.",
      data: responseData,
    });
  } catch (error) {
    console.error("Live summary error:", error);
    return res.status(500).json({ status: false, message: "Internal server error.", error: error.message });
  }
};

// Helper: aggregate top gift receivers or senders from real History (type: 1) in a time window
async function aggregateGiftLeaderboard({ startDate, endDate, groupField, limit = 50, loginUserObjId = null }) {
  const matchStage = {
    type: 1,
    [groupField]: { $ne: null },
    createdAt: { $gte: startDate, $lt: endDate },
  };

  const [ranked, totalAgg] = await Promise.all([
    History.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: `$${groupField}`,
          totalCoins: { $sum: "$coin" },
          giftCount: { $sum: 1 },
        },
      },
      { $sort: { totalCoins: -1, giftCount: -1 } },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          pipeline: [
            {
              $project: {
                _id: 1,
                name: 1,
                userName: 1,
                image: 1,
                isVerified: 1,
                isProfileImageBanned: 1,
                uniqueId: 1,
              },
            },
          ],
          as: "user",
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: false } },
      { $limit: limit },
    ]),
    History.aggregate([
      { $match: matchStage },
      { $group: { _id: null, totalPool: { $sum: "$coin" } } },
    ]),
  ]);

  const totalPool = totalAgg?.[0]?.totalPool || 0;

  let myRank = 0;
  let myCoins = 0;

  const formatted = ranked.map((entry, idx) => {
    const rank = idx + 1;
    const uid = entry.user?._id?.toString() || "";
    if (loginUserObjId && uid === loginUserObjId.toString()) {
      myRank = rank;
      myCoins = entry.totalCoins || 0;
    }
    return {
      rank,
      userId: uid,
      name: entry.user?.name || entry.user?.userName || "User",
      userName: entry.user?.userName || "",
      image: entry.user?.image || "",
      isVerified: entry.user?.isVerified || false,
      isProfileImageBanned: entry.user?.isProfileImageBanned || false,
      uniqueId: entry.user?.uniqueId || "",
      totalCoins: entry.totalCoins || 0,
      giftCount: entry.giftCount || 0,
    };
  });

  if (loginUserObjId && myRank === 0) {
    const myAgg = await History.aggregate([
      { $match: { ...matchStage, [groupField]: loginUserObjId } },
      { $group: { _id: null, totalCoins: { $sum: "$coin" } } },
    ]);
    myCoins = myAgg?.[0]?.totalCoins || 0;
    if (myCoins > 0) {
      const higherCount = await History.aggregate([
        { $match: matchStage },
        { $group: { _id: `$${groupField}`, totalCoins: { $sum: "$coin" } } },
        { $match: { totalCoins: { $gt: myCoins } } },
        { $count: "count" },
      ]);
      myRank = (higherCount?.[0]?.count || 0) + 1;
    }
  }

  return { list: formatted, totalPool, myRank, myCoins };
}

// Get PK Super League real dynamic leaderboard ("Point Got" & "Gift sent")
exports.fetchPkSuperLeague = async (req, res) => {
  try {
    const loginUserIdStr = (req.query.userId || "").toString().trim();
    const loginUserObjId = mongoose.Types.ObjectId.isValid(loginUserIdStr)
      ? new mongoose.Types.ObjectId(loginUserIdStr)
      : null;
    const roundParam = (req.query.round || "current").toString().toLowerCase();

    const now = moment().tz("Asia/Kolkata");
    const currentWeekStart = now.clone().startOf("isoWeek");
    const roundStartMoment = roundParam === "past"
      ? currentWeekStart.clone().subtract(1, "week")
      : currentWeekStart;
    const roundEndMoment = roundStartMoment.clone().add(1, "week");

    // Epoch reference for sequential round number
    const epochStart = moment.tz("2020-01-06 00:00:00", "Asia/Kolkata");
    const roundNumber = Math.max(1, Math.floor(roundStartMoment.diff(epochStart, "weeks")) + 1);

    const startDate = roundStartMoment.toDate();
    const endDate = roundEndMoment.toDate();

    const [pointGotData, giftSentData, loginUserDoc] = await Promise.all([
      aggregateGiftLeaderboard({
        startDate,
        endDate,
        groupField: "otherUserId",
        limit: 50,
        loginUserObjId,
      }),
      aggregateGiftLeaderboard({
        startDate,
        endDate,
        groupField: "userId",
        limit: 50,
        loginUserObjId,
      }),
      loginUserObjId
        ? User.findById(loginUserObjId).select("name userName image isVerified isProfileImageBanned uniqueId").lean()
        : Promise.resolve(null),
    ]);

    const totalPool = pointGotData.totalPool || giftSentData.totalPool || 0;
    const rewardShares = [0.25, 0.18, 0.12, 0.08, 0.06, 0.05, 0.04, 0.03, 0.02, 0.02];

    const pointGotList = pointGotData.list.map((item, idx) => ({
      ...item,
      points: item.totalCoins,
      estRewards: idx < rewardShares.length && totalPool > 0 && item.totalCoins > 0
        ? Math.floor(totalPool * rewardShares[idx])
        : 0,
    }));

    const giftSentList = giftSentData.list.map((item, idx) => ({
      ...item,
      coinsSent: item.totalCoins,
      estRewards: idx < rewardShares.length && totalPool > 0 && item.totalCoins > 0
        ? Math.floor(totalPool * rewardShares[idx])
        : 0,
    }));

    return res.status(200).json({
      status: true,
      message: "PK Super League retrieved successfully.",
      data: {
        roundType: roundParam === "past" ? "past" : "current",
        roundNumber,
        dateRange: `${roundStartMoment.format("HH:mm DD/MM/YYYY")} - ${roundEndMoment.clone().subtract(1, "minute").format("HH:mm DD/MM/YYYY")}`,
        totalPool,
        pointGotList,
        giftSentList,
        myUser: {
          userId: loginUserDoc?._id?.toString() || loginUserIdStr,
          name: loginUserDoc?.name || loginUserDoc?.userName || "You",
          userName: loginUserDoc?.userName || "",
          image: loginUserDoc?.image || "",
          isVerified: loginUserDoc?.isVerified || false,
          isProfileImageBanned: loginUserDoc?.isProfileImageBanned || false,
          pointGotRank: pointGotData.myRank,
          pointGotScore: pointGotData.myCoins,
          giftSentRank: giftSentData.myRank,
          giftSentScore: giftSentData.myCoins,
        },
      },
    });
  } catch (error) {
    console.error("fetchPkSuperLeague error:", error);
    return res.status(500).json({ status: false, message: "Internal server error.", error: error.message });
  }
};

// Get Hour Star Board real dynamic leaderboard ("This Hour" / "Last Hour", "Talent Board" / "User Board")
exports.fetchHourStarBoard = async (req, res) => {
  try {
    const loginUserIdStr = (req.query.userId || "").toString().trim();
    const hostIdStr = (req.query.hostId || "").toString().trim();

    const loginUserObjId = mongoose.Types.ObjectId.isValid(loginUserIdStr)
      ? new mongoose.Types.ObjectId(loginUserIdStr)
      : null;
    const hostObjId = mongoose.Types.ObjectId.isValid(hostIdStr)
      ? new mongoose.Types.ObjectId(hostIdStr)
      : null;

    const now = moment().tz("Asia/Kolkata");
    const thisHourStart = now.clone().startOf("hour");
    const thisHourEnd = thisHourStart.clone().add(1, "hour");
    const lastHourStart = thisHourStart.clone().subtract(1, "hour");
    const lastHourEnd = thisHourStart.clone();

    const secondsRemaining = Math.max(0, Math.floor((thisHourEnd.valueOf() - now.valueOf()) / 1000));

    const [
      thisHourTalent,
      thisHourUser,
      lastHourTalent,
      lastHourUser,
      hostThisHourAgg,
      loginUserDoc,
    ] = await Promise.all([
      aggregateGiftLeaderboard({
        startDate: thisHourStart.toDate(),
        endDate: thisHourEnd.toDate(),
        groupField: "otherUserId",
        limit: 50,
        loginUserObjId,
      }),
      aggregateGiftLeaderboard({
        startDate: thisHourStart.toDate(),
        endDate: thisHourEnd.toDate(),
        groupField: "userId",
        limit: 50,
        loginUserObjId,
      }),
      aggregateGiftLeaderboard({
        startDate: lastHourStart.toDate(),
        endDate: lastHourEnd.toDate(),
        groupField: "otherUserId",
        limit: 50,
        loginUserObjId,
      }),
      aggregateGiftLeaderboard({
        startDate: lastHourStart.toDate(),
        endDate: lastHourEnd.toDate(),
        groupField: "userId",
        limit: 50,
        loginUserObjId,
      }),
      hostObjId
        ? History.aggregate([
            {
              $match: {
                type: 1,
                otherUserId: hostObjId,
                createdAt: { $gte: thisHourStart.toDate(), $lt: thisHourEnd.toDate() },
              },
            },
            { $group: { _id: null, totalCoins: { $sum: "$coin" }, giftCount: { $sum: 1 } } },
          ])
        : Promise.resolve([]),
      loginUserObjId
        ? User.findById(loginUserObjId).select("name userName image isVerified isProfileImageBanned uniqueId").lean()
        : Promise.resolve(null),
    ]);

    const top1Talent = lastHourTalent.list[0] || thisHourTalent.list[0] || null;
    const top1User = lastHourUser.list[0] || thisHourUser.list[0] || null;
    const hostHourStars = hostThisHourAgg?.[0]?.totalCoins || 0;

    return res.status(200).json({
      status: true,
      message: "Hour Star Board retrieved successfully.",
      data: {
        thisHourLabel: `${thisHourStart.format("HH:mm")}-${thisHourEnd.format("HH:mm")}`,
        lastHourLabel: `${lastHourStart.format("HH:mm")}-${lastHourEnd.format("HH:mm")}`,
        secondsRemaining,
        hostHourStars,
        top1Talent,
        top1User,
        top1LikeCount: (top1Talent?.giftCount || 0) + (top1User?.giftCount || 0),
        thisHourTalentList: thisHourTalent.list,
        thisHourUserList: thisHourUser.list,
        lastHourTalentList: lastHourTalent.list,
        lastHourUserList: lastHourUser.list,
        myUser: {
          userId: loginUserDoc?._id?.toString() || loginUserIdStr,
          name: loginUserDoc?.name || loginUserDoc?.userName || "You",
          userName: loginUserDoc?.userName || "",
          image: loginUserDoc?.image || "",
          isVerified: loginUserDoc?.isVerified || false,
          isProfileImageBanned: loginUserDoc?.isProfileImageBanned || false,
          thisHourTalentRank: thisHourTalent.myRank,
          thisHourTalentCoins: thisHourTalent.myCoins,
          thisHourUserRank: thisHourUser.myRank,
          thisHourUserCoins: thisHourUser.myCoins,
          lastHourTalentRank: lastHourTalent.myRank,
          lastHourTalentCoins: lastHourTalent.myCoins,
          lastHourUserRank: lastHourUser.myRank,
          lastHourUserCoins: lastHourUser.myCoins,
        },
      },
    });
  } catch (error) {
    console.error("fetchHourStarBoard error:", error);
    return res.status(500).json({ status: false, message: "Internal server error.", error: error.message });
  }
};
