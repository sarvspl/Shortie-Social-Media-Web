const axios = require("axios");
const User = require("../../models/user.model");

//import model
const FollowerFollowing = require("../../models/followerFollowing.model");
const LikeHistoryOfPostOrVideo = require("../../models/likeHistoryOfpostOrvideo.model");
const History = require("../../models/history.model");
const SearchHistory = require("../../models/searchHistory.model");
const Notification = require("../../models/notification.model");
const ChatTopic = require("../../models/chatTopic.model");
const Chat = require("../../models/chat.model");
const Video = require("../../models/video.model");
const Post = require("../../models/post.model");
const PostOrVideoComment = require("../../models/postOrvideoComment.model");
const LikeHistoryOfpostOrvideoComment = require("../../models/likeHistoryOfpostOrvideoComment.model");
const Report = require("../../models/report.model");
const HashTagUsageHistory = require("../../models/hashTagUsageHistory.model");
const WatchHistory = require("../../models/watchHistory.model");
const Complaint = require("../../models/complaint.model");
const WithdrawRequest = require("../../models/withDrawRequest.model");
const VerificationRequest = require("../../models/verificationRequest.model");
const SongFavorite = require("../../models/songFavorite.model");
const LiveHistory = require("../../models/liveHistory.model");
const ChatRequestTopic = require("../../models/chatRequestTopic.model");
const ChatRequest = require("../../models/chatRequest.model");
const Story = require("../../models/story.model");
const StoryView = require("../../models/storyView.model");
const StoryReaction = require("../../models/storyReaction.model");

//mongoose
const mongoose = require("mongoose");

//Cryptr
const Cryptr = require("cryptr");
const cryptr = new Cryptr("myTotallySecretKey");

//deleteFromStorage
const { deleteFromStorage } = require("../../util/storageHelper");

//generateUniqueId
const { generateUniqueId } = require("../../util/generateUniqueId");

//generateHistoryUniqueId
const { generateHistoryUniqueId } = require("../../util/generateHistoryUniqueId");

//private key
const admin = require("../../util/privateKey");

//user function
const userFunction = async (user, data_) => {
  const data = data_.body;

  user.name = data?.name ? data?.name?.trim() : user.name;
  user.userName = data?.userName ? data?.userName?.trim() : user.userName;
  user.gender = data?.gender ? data?.gender?.toLowerCase().trim() : user.gender;
  user.bio = data?.bio ? data?.bio?.trim() : user.bio;
  user.age = data?.age ? data?.age : user.age;

  if (data.image) {
    user.image = data.image;
  } else {
    user.image = user.image;
  }

  user.email = data?.email ? data?.email?.trim() : user.email;
  user.mobileNumber = data.mobileNumber ? data.mobileNumber : user.mobileNumber;

  user.countryFlagImage = data.countryFlagImage ? data.countryFlagImage : user.countryFlagImage;
  user.country = data.country ? data.country : user.country;
  user.ipAddress = data.ipAddress ? data.ipAddress : user.ipAddress;

  user.loginType = data.loginType ? data.loginType : user.loginType;
  user.identity = data.identity ? data.identity : user.identity;
  user.fcmToken = data.fcmToken ? data.fcmToken : user.fcmToken;
  user.uniqueId = !user.uniqueId ? await generateUniqueId() : user.uniqueId;

  await user.save();
  return user;
};

//check the user is exists or not with loginType 3 quick(identity)
exports.checkUser = async (req, res) => {
  try {
    if (!req.query.identity) {
      return res.status(200).json({ status: false, message: "identity must be requried.", isLogin: false });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({
        status: true,
        message: "User must have to sign up.",
        isLogin: false,
      });
    }
    if (!req.query.identity) {
      return res.status(200).json({ status: false, message: "identity must be requried.", isLogin: false });
    }

    const user = await User.findOne({ identity: req.query.identity, loginType: 3 });
    if (user) {
      return res.status(200).json({
        status: true,
        message: "User login Successfully.",
        isLogin: true,
      });
    } else {
      return res.status(200).json({
        status: true,
        message: "User must have to sign up.",
        isLogin: false,
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: false,
      message: error.message || "Internal Sever Error",
    });
  }
};

//user login and sign up
exports.loginOrSignUp = async (req, res) => {
  try {
    if (!req.body.identity || req.body.loginType === undefined) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    if (!req.body.fcmToken) {
      req.body.fcmToken = "connect_default_token";
    }

    if (mongoose.connection.readyState !== 1) {
      const offlineUser = {
        _id: "650000000000000000000002",
        name: req.body.name || "Quick User",
        userName: req.body.userName || "@quickuser",
        gender: req.body.gender || "male",
        age: 25,
        image: req.body.image || "https://images.pexels.com/photos/983564/pexels-photo-983564.jpeg",
        country: "India",
        bio: "",
        identity: req.body.identity,
        fcmToken: req.body.fcmToken,
        loginType: req.body.loginType,
        coin: 5000,
        isBlock: false,
        isVerified: false,
        uniqueId: "100001",
      };
      return res.status(200).json({
        status: true,
        message: "The user has successfully logged in.",
        user: offlineUser,
        signUp: true,
      });
    }

    let userQuery;

    const loginType = req?.body?.loginType;
    const identity = req?.body?.identity;

    if (loginType === 1) {
      if (!req.body.mobileNumber) {
        return res.status(200).json({ status: false, message: "mobileNumber must be required." });
      }

      const inputNum = req.body.mobileNumber.toString().trim();
      const numDigits = inputNum.replace(/[^0-9]/g, "");
      const tenDigits = numDigits.length >= 10 ? numDigits.slice(-10) : numDigits;
      const orConditions = [
        { mobileNumber: inputNum },
        ...(numDigits ? [{ mobileNumber: `+${numDigits}` }, { mobileNumber: numDigits }] : []),
        ...(tenDigits.length >= 7 ? [{ mobileNumber: { $regex: `${tenDigits}\\s*$` } }] : []),
        ...(identity && identity.toString().startsWith("PHONE_") ? [{ identity: identity.toString().trim() }] : []),
      ];
      userQuery = await User.findOne({ $or: orConditions });
    } else if (loginType === 2) {
      if (!req.body.email) {
        return res.status(200).json({ status: false, message: "email must be required." });
      }

      userQuery = await User.findOne({ email: req?.body?.email?.trim() });
    } else if (loginType === 3) {
      if (!req.body.identity) {
        return res.status(200).json({ status: false, message: "identity must be required." });
      }

      userQuery = await User.findOne({ identity: identity, email: req?.body?.email?.trim() }); //email field always be identity
    } else if (loginType === 4) {
      if (!req.body.email) {
        return res.status(200).json({ status: false, message: "email must be required." });
      }

      userQuery = await User.findOne({ email: req?.body?.email?.trim(), loginType: 4 });
    } else {
      return res.status(200).json({ status: false, message: "loginType must be passed valid." });
    }

    const user = userQuery;

    if (user) {
      console.log("User is already exist ............");

      if (user.isBlock) {
        return res.status(200).json({ status: false, message: "You are blocked by the admin." });
      }

      if (!user.name && req.body.name) user.name = req.body.name.trim();
      if (!user.userName && req.body.userName) user.userName = req.body.userName.trim();
      if (!user.image && req.body.image) user.image = req.body.image.trim();
      user.fcmToken = req.body.fcmToken ? req.body.fcmToken.trim() : user.fcmToken;
      // If admin-created fake user has no loginType, set it now based on how they are logging in
      if (!user.loginType && loginType) user.loginType = loginType;
      // If admin-created fake user has no identity, set it now
      if (!user.identity && req.body.identity) user.identity = req.body.identity;
      user.lastlogin = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      await user.save();

      if (loginType === 3) {
        const user_ = await userFunction(user, req);

        return res.status(200).json({
          status: true,
          message: "The user has successfully logged in.",
          user: user_,
          signUp: false,
        });
      }

      return res.status(200).json({
        status: true,
        message: "The user has successfully logged in.",
        user: user,
        signUp: false,
      });
    } else {
      console.log("User signup:    ");

      const uniqueId = generateHistoryUniqueId();
      const bonusCoins = settingJSON.loginBonus ? settingJSON.loginBonus : 5000;

      const newUser = new User();
      newUser.date = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      newUser.coin = bonusCoins;

      const user = await userFunction(newUser, req);

      res.status(200).json({
        status: true,
        message: "A new user has registered an account.",
        signUp: true,
        user: user,
      });

      await History.create({
        otherUserId: newUser._id,
        coin: bonusCoins,
        uniqueId: uniqueId,
        type: 5,
        date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
      });

      if (user.fcmToken && user.fcmToken !== null) {
        const adminPromise = await admin;

        const payload = {
          token: user.fcmToken,
          notification: {
            title: "🎁 Welcome Bonus! 🎁",
            body: "✨ Congratulations! You have received a login bonus. Thank you for joining us.",
          },
          data: {
            type: "LOGINBONUS",
          },
        };

        adminPromise
          .messaging()
          .send(payload)
          .then((response) => {
            console.log("Successfully sent with response: ", response);
          })
          .catch((error) => {
            console.log("Error sending message: ", error);
          });
      }

      if (req?.body?.image && settingJSON.postBanned) {
        const userImage = req?.body?.image;

        const checks = [];
        if (settingJSON.postBanned.includes("1")) checks.push("nudity-2.1");
        if (settingJSON.postBanned.includes("2")) checks.push("offensive");
        if (settingJSON.postBanned.includes("3")) checks.push("violence");
        if (settingJSON.postBanned.includes("4")) checks.push("gore-2.0");
        if (settingJSON.postBanned.includes("5")) checks.push("weapon");
        if (settingJSON.postBanned.includes("6")) checks.push("tobacco");
        if (settingJSON.postBanned.includes("7")) checks.push("recreational_drug,medical");
        if (settingJSON.postBanned.includes("8")) checks.push("gambling");
        if (settingJSON.postBanned.includes("9")) checks.push("alcohol");
        if (settingJSON.postBanned.includes("10")) checks.push("money");
        if (settingJSON.postBanned.includes("11")) checks.push("self-harm");

        console.log("Checks for user image moderation =====================================", checks);

        if (checks.length > 0 && userImage) {
          try {
            const response = await axios.get("https://api.sightengine.com/1.0/check.json", {
              params: {
                url: userImage,
                models: checks.join(","),
                api_user: settingJSON?.sightengineUser,
                api_secret: settingJSON?.sightengineSecret,
              },
            });

            const result = response.data;
            console.log("Image moderation result for user profile image: ", userImage, ":", result);

            let isBanned = false;

            for (const check of checks) {
              if (
                check === "nudity-2.1" &&
                (result.nudity?.sexual_activity > 0.7 ||
                  result.nudity?.sexual_display > 0.7 ||
                  result.nudity?.erotica > 0.7 ||
                  result.nudity?.very_suggestive > 0.7 ||
                  result.nudity?.suggestive > 0.7 ||
                  result.nudity?.mildly_suggestive > 0.7)
              ) {
                isBanned = true;
              }

              if (check === "offensive" && result.offensive?.prob > 0.7) isBanned = true;
              if (check === "violence" && result.violence?.prob > 0.7) isBanned = true;
              if (check === "gore-2.0" && result.gore?.prob > 0.7) isBanned = true;
              if (check === "weapon" && result.weapon?.prob > 0.7) isBanned = true;
              if (check === "tobacco" && result.tobacco?.prob > 0.7) isBanned = true;
              if (check === "recreational_drug,medical" && result.drugs?.prob > 0.7) isBanned = true;
              if (check === "gambling" && result.gambling?.prob > 0.7) isBanned = true;
              if (check === "alcohol" && result.alcohol?.prob > 0.7) isBanned = true;
              if (check === "money" && result.money?.prob > 0.7) isBanned = true;
              if (check === "self-harm" && result.selfharm?.prob > 0.7) isBanned = true;
            }

            await User.updateOne(
              { _id: user._id }, //
              { isProfileImageBanned: isBanned },
            );

            console.log(`Image ${userImage} isBanned for user profile image:: ${isBanned}`);

            if (isBanned && user?.fcmToken !== null) {
              const adminPromise = await admin;

              const payload = {
                token: user?.fcmToken,
                notification: {
                  title: "🚫 Profile Picture Policy Violation 🚫",
                  body: "The profile picture you updated doesn’t follow our guidelines. Please upload a compliant image to ensure uninterrupted access. Thank you for your cooperation! 🙏",
                },
                data: {
                  type: "PROFILE_PICTURE_BANNED",
                },
              };

              try {
                if (isBanned) {
                  const response = await adminPromise.messaging().send(payload);
                  console.log("Successfully sent notification: ", response);
                } else {
                  console.log("Profile picture not banned");
                }
              } catch (error) {
                console.error("Error sending notification: ", error);
              }
            }
          } catch (error) {
            console.log(`Error processing user profile image: ${userImage}:`, error.response?.data || error.message);
          }
        } else {
          console.log("No checks selected or no image URL provided.");
        }
      }
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Sever Error" });
  }
};

//update profile of the user
exports.update = async (req, res) => {
  try {
    if (!req.query.userId) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    if (!mongoose.Types.ObjectId.isValid(req.query.userId)) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      return res.status(200).json({
        status: false,
        message: "Invalid userId format. It must be a valid ObjectId.",
      });
    }

    const [user, existingUser] = await Promise.all([User.findOne({ _id: req.query.userId }), req?.body?.userName.trim() ? User.findOne({ userName: req.body.userName.trim() })?.lean() : null]);

    if (!user) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      return res.status(200).json({ status: false, message: "User does not found." });
    }

    if (user.isBlock) {
      if (req?.body?.image) {
        await deleteFromStorage(req?.body?.image);
      }

      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    if (req.body.userName) {
      if (existingUser && existingUser._id.toString() !== user._id.toString()) {
        if (req?.body?.image) {
          await deleteFromStorage(req?.body?.image);
        }

        return res.status(200).json({ status: false, message: "This username is already taken by another user." });
      }

      user.userName = req.body.userName.trim();
    }

    if (req?.body?.image) {
      await deleteFromStorage(user?.image);

      user.image = req?.body?.image ? req?.body?.image : user.image;
    }

    user.name = req.body.name ? req.body.name : user.name;
    user.userName = req.body.userName ? req.body.userName : user.userName;
    user.mobileNumber = req.body.mobileNumber ? req.body.mobileNumber : user.mobileNumber;
    user.gender = req.body.gender ? req.body.gender?.toLowerCase()?.trim() : user.gender;
    user.bio = req.body.bio ? req.body.bio : user.bio;
    user.countryFlagImage = req.body.countryFlagImage ? req.body.countryFlagImage : user.countryFlagImage;
    user.country = req.body.country ? req.body.country : user.country;
    await user.save();

    return res.status(200).json({ status: true, message: "The user's profile has been modified.", user: user });
  } catch (error) {
    if (req?.body?.image) {
      await deleteFromStorage(req?.body?.image);
    }

    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get user profile who login
exports.getProfile = async (req, res) => {
  try {
    if (!req.query.userId || !mongoose.Types.ObjectId.isValid(req.query.userId)) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const user = await User.findOne({ _id: req.query.userId }).lean();
    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found!" });
    }

    if (req.query.fcmToken && typeof req.query.fcmToken === "string" && req.query.fcmToken.trim().length > 20 && !req.query.fcmToken.startsWith("token_") && !req.query.fcmToken.startsWith("dummy") && !req.query.fcmToken.startsWith("connect_default")) {
      User.updateOne({ _id: user._id }, { $set: { fcmToken: req.query.fcmToken.trim() } }).catch((err) => console.warn("Failed updating fcmToken in getProfile:", err.message));
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    const momentTz = require("moment-timezone");
    const thisHourStart = momentTz().tz("Asia/Kolkata").startOf("hour").toDate();
    const thisHourEnd = momentTz().tz("Asia/Kolkata").startOf("hour").add(1, "hour").toDate();

    const [hourStarAgg, totalLikesOfVideoPost, totalLiveHosted] = await Promise.all([
      History.aggregate([
        { $match: { type: 1, otherUserId: user._id, createdAt: { $gte: thisHourStart, $lt: thisHourEnd } } },
        { $group: { _id: null, totalCoins: { $sum: "$coin" } } },
      ]),
      LikeHistoryOfPostOrVideo.countDocuments({ uploaderId: user._id }),
      LiveHistory.countDocuments({ userId: user._id }),
    ]);

    const hourStars = hourStarAgg?.[0]?.totalCoins || 0;
    const isVipActive = Boolean(user.isVip && (!user.vipExpiry || new Date(user.vipExpiry) > new Date()));
    const level = 1 + Math.floor(Math.sqrt((Number(user.receivedCoin || 0) + Number(user.purchasedCoin || 0)) / 500));

    const enrichedUser = {
      ...user,
      isVip: isVipActive,
      level,
      hourStars,
      totalLiveHosted,
      totalLikesOfVideoPost,
    };

    return res.status(200).json({ status: true, message: "The user has retrieved their profile.", user: enrichedUser });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: false,
      error: error.message || "Internal Server Error",
    });
  }
};

//get user profile with total count of followers, total count of following and total count of videos and posts's likes (for own user profile)
exports.getUserProfile = async (req, res, next) => {
  try {
    const { userId: userIdStr, toUserId: toUserIdStr } = req.query;
    if (!userIdStr || !toUserIdStr) {
      return res.status(200).json({ status: false, message: "Oops! Invalid details!" });
    }

    const userId = new mongoose.Types.ObjectId(userIdStr);
    const toUserId = new mongoose.Types.ObjectId(toUserIdStr);

    const [user, followStatusAgg, totalLikesOfVideoPost, stories, hourStarAgg, totalLiveHosted] = await Promise.all([
      User.findById(userId).lean(),
      FollowerFollowing.aggregate([
        {
          $facet: {
            isFollow: [
              { $match: { fromUserId: toUserId, toUserId: userId } },
              { $limit: 1 },
            ],
            totalFollowers: [
              { $match: { toUserId: userId } },
              { $count: "count" },
            ],
            totalFollowing: [
              { $match: { fromUserId: userId } },
              { $count: "count" },
            ],
          },
        },
      ]),
      LikeHistoryOfPostOrVideo.countDocuments({ uploaderId: userId }),
      Story.aggregate([
        { $match: { user: userId } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: "songs",
            localField: "backgroundSong",
            foreignField: "_id",
            as: "backgroundSong",
          },
        },
        { $unwind: { path: "$backgroundSong", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            mediaImageUrl: 1,
            mediaVideoUrl: 1,
            viewsCount: 1,
            reactionsCount: 1,
            storyType: 1,
            duration: 1,
            createdAt: 1,
            backgroundSong: {
              _id: "$backgroundSong._id",
              songTitle: "$backgroundSong.songTitle",
              songImage: "$backgroundSong.songImage",
              singerName: "$backgroundSong.singerName",
              songTime: "$backgroundSong.songTime",
              songLink: "$backgroundSong.songLink",
            },
          },
        },
      ]),
      (() => {
        const momentTz = require("moment-timezone");
        const thisHourStart = momentTz().tz("Asia/Kolkata").startOf("hour").toDate();
        const thisHourEnd = momentTz().tz("Asia/Kolkata").startOf("hour").add(1, "hour").toDate();
        return History.aggregate([
          { $match: { type: 1, otherUserId: userId, createdAt: { $gte: thisHourStart, $lt: thisHourEnd } } },
          { $group: { _id: null, totalCoins: { $sum: "$coin" } } },
        ]);
      })(),
      LiveHistory.countDocuments({ userId }),
    ]);

    if (!user) {
      return res.status(200).json({ status: false, message: "User not found." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "You are blocked by the admin." });
    }

    const followData = followStatusAgg[0] || {};
    const isFollow = (followData.isFollow || []).length > 0;
    const totalFollowers = followData.totalFollowers?.[0]?.count || 0;
    const totalFollowing = followData.totalFollowing?.[0]?.count || 0;
    const hourStars = hourStarAgg?.[0]?.totalCoins || 0;
    const isVipActive = Boolean(user.isVip && (!user.vipExpiry || new Date(user.vipExpiry) > new Date()));
    const level = 1 + Math.floor(Math.sqrt((Number(user.receivedCoin || 0) + Number(user.purchasedCoin || 0)) / 500));
    const isHostInAgency = await User.exists({ hostList: user._id });
    const isAgencyMember = Boolean(
      (user?.agentRole && String(user.agentRole).trim() !== "") ||
      (user?.agencyCode && String(user.agencyCode).trim() !== "") ||
      (user?.invitedByAgencyCode && String(user.invitedByAgencyCode).trim() !== "") ||
      isHostInAgency
    );

    const userProfileData = {
      user: {
        name: user?.name,
        userName: user?.userName,
        bio: user?.bio,
        gender: user?.gender,
        image: user?.image,
        countryFlagImage: user?.countryFlagImage,
        country: user?.country,
        isVerified: user?.isVerified,
        isFollow,
        isFake: user?.isFake,
        isProfileImageBanned: user?.isProfileImageBanned,
        uniqueId: user?.uniqueId || "",
        createdAt: user?.createdAt || null,
        coin: user?.coin || 0,
        receivedCoin: user?.receivedCoin || 0,
        receivedGift: user?.receivedGift || 0,
        isLive: user?.isLive || false,
        isVip: isVipActive,
        vipTier: user?.vipTier || "",
        vipExpiry: user?.vipExpiry || null,
        level,
        hourStars,
        totalLiveHosted: totalLiveHosted || 0,
        agentRole: user?.agentRole || "",
        agencyCode: user?.agencyCode || "",
        invitedByAgencyCode: user?.invitedByAgencyCode || "",
        isAgencyMember,
      },
      totalFollowers,
      totalFollowing,
      totalLikesOfVideoPost,
    };

    return res.status(200).json({
      status: true,
      message: "Retrieve the profile information.",
      userProfileData,
      stories,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

//get user's coin
exports.getUserCoin = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const user = await User.findOne({ _id: req.query.userId }).lean();
    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found!" });
    }

    if (req.query.fcmToken && typeof req.query.fcmToken === "string" && req.query.fcmToken.trim().length > 20 && !req.query.fcmToken.startsWith("token_") && !req.query.fcmToken.startsWith("dummy") && !req.query.fcmToken.startsWith("connect_default")) {
      User.updateOne({ _id: user._id }, { $set: { fcmToken: req.query.fcmToken.trim() } }).catch((err) => console.warn("Failed updating fcmToken in getProfile:", err.message));
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    return res.status(200).json({ status: true, message: "The user has retrieved their profile.", userCoin: user.coin });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: false,
      error: error.message || "Internal Server Error",
    });
  }
};

//get all reveived gift by user
exports.receviedGiftByUser = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be requried." });
    }

    const start = req.query.start ? parseInt(req.query.start) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit) : 10;

    const userId = new mongoose.Types.ObjectId(req.query.userId);

    const [user, history] = await Promise.all([
      User.findOne({ _id: userId }).lean(),
      History.aggregate([
        {
          $match: {
            $and: [{ otherUserId: userId }, { type: 1 }, { giftId: { $ne: null } }],
          },
        },
        {
          $lookup: {
            from: "gifts",
            localField: "giftId",
            foreignField: "_id",
            as: "gift",
          },
        },
        {
          $unwind: {
            path: "$gift",
            preserveNullAndEmptyArrays: false,
          },
        },
        {
          $group: {
            _id: "$gift",
            total: { $sum: 1 }, //total of particular gift received by particular user
            giftCoin: { $first: "$gift.coin" },
            giftImage: { $first: "$gift.image" },
            giftSvgaImage: { $first: "$gift.svgaImage" },
            giftType: { $first: "$gift.type" },
          },
        },
        {
          $project: {
            _id: 0,
            total: 1,
            giftCoin: 1,
            giftImage: 1,
            giftSvgaImage: 1,
            giftType: 1,
          },
        },
        { $sort: { createdAt: -1 } },
        { $skip: (start - 1) * limit }, //how many records you want to skip
        { $limit: limit },
      ]),
    ]);

    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    return res.status(200).json({ status: true, message: "Retrieve all gifts that have been received.", data: history });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, message: "Internal server error" });
  }
};

//update password
exports.updatePassword = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be requried." });
    }

    if (!req.body.oldPass || !req.body.newPass || !req.body.confirmPass) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details." });
    }

    const user = await User.findOne({ _id: req.query.userId });
    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    if (cryptr.decrypt(user.password) !== req.body.oldPass) {
      return res.status(200).json({ status: false, message: "Oops ! Password doesn't match." });
    }

    if (req.body.newPass !== req.body.confirmPass) {
      return res.status(200).json({ status: false, message: "Oops ! New Password and Confirm Password doesn't match." });
    } else {
      user.password = cryptr.encrypt(req?.body?.newPass);
      await user.save();

      return res.status(200).json({
        status: true,
        message: "The user has successfully changed their password.",
      });
    }
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//set Password
exports.setPassword = async (req, res) => {
  try {
    if (!req.query.email) {
      return res.status(200).json({ status: false, message: "Email must be required." });
    }

    if (!req.body.newPassword || !req.body.confirmPassword) {
      return res.status(200).json({ status: false, message: "Oops! Invalid details." });
    }

    const userPromise = User.findOne({ email: req.query.email });
    const cryptrEncryptPromise = cryptr.encrypt(req.body.newPassword);

    const [user, encryptedPassword] = await Promise.all([userPromise, cryptrEncryptPromise]);

    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found with that email." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "You are blocked by the admin." });
    }

    if (encryptedPassword === req.body.confirmPassword) {
      user.password = encryptedPassword;
      await user.save();

      //I want to decrypt the password for response
      user.password = await cryptr.decrypt(user.password);

      return res.status(200).json({
        status: true,
        message: "The user has successfully changed their password.",
        user: user,
      });
    } else {
      return res.status(200).json({ status: false, message: "Password does not match." });
    }
  } catch (error) {
    console.error(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//delete user account
exports.deleteUserAccount = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be required!" });
    }

    let user;
    if (mongoose.Types.ObjectId.isValid(req.query.userId)) {
      user = await User.findById(req.query.userId);
    } else {
      user = await User.findOne({
        $or: [
          { identity: req.query.userId },
          { mobileNumber: req.query.userId.replace("user_", "") },
          { userName: req.query.userId },
        ],
      });
    }

    if (!user) {
      return res.status(200).json({ status: true, message: "User account has been deleted." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "You are blocked by the admin." });
    }

    res.status(200).json({ status: true, message: "User account has been deleted." });

    const [videosToDelete, postsToDelete, chatRequests, chats, verificationRequests, reports, stories] = await Promise.all([
      Video.find({ userId: user?._id }),
      Post.find({ userId: user?._id }),
      ChatRequest.find({ senderUserId: user?._id }),
      Chat.find({ senderUserId: user?._id }),
      VerificationRequest.find({ userId: user?._id }),
      Report.find({ $or: [{ userId: user?._id }, { toUserId: user?._id }] }),
      Story.find({ user: user?._id }),
    ]);

    if (user?.image) {
      await deleteFromStorage(user?.image);
    }

    for (const story of stories) {
      if (story.mediaImageUrl) {
        deleteFromStorage(story.mediaImageUrl);
      }

      if (story.mediaVideoUrl) {
        deleteFromStorage(story.mediaVideoUrl);
      }

      await Promise.all([StoryReaction.deleteMany({ storyId: story._id }), StoryView.deleteMany({ storyId: story._id }), Story.deleteOne({ _id: story._id })]);
    }

    if (videosToDelete.length > 0) {
      await videosToDelete.map(async (video) => {
        if (video?.videoImage) {
          await deleteFromStorage(video?.videoImage);
        }

        if (video?.videoUrl) {
          await deleteFromStorage(video?.videoUrl);
        }

        await Promise.all([
          LikeHistoryOfPostOrVideo.deleteMany({ videoId: video._id }),
          PostOrVideoComment.deleteMany({ videoId: video._id }),
          LikeHistoryOfpostOrvideoComment.deleteMany({ videoId: video._id }),
          WatchHistory.deleteMany({ videoId: video._id }),
          HashTagUsageHistory.deleteMany({ videoId: video._id }),
          Notification.deleteMany({ $or: [{ otherUserId: video?.userId }, { userId: video?.userId }] }),
          Report.deleteMany({ videoId: video._id }),
          Video.deleteOne({ _id: video._id }),
        ]);
      });
    }

    if (postsToDelete.length > 0) {
      await postsToDelete.map(async (post) => {
        if (post?.mainPostImage) {
          await deleteFromStorage(post?.mainPostImage);
        }

        if (post.postImage.length > 0) {
          for (let imageObj of post?.postImage) {
            const imageUrl = imageObj.url; // Extract URL from object

            if (imageUrl) {
              await deleteFromStorage(imageUrl);
            }
          }
        }

        await Promise.all([
          LikeHistoryOfPostOrVideo.deleteMany({ postId: post._id }),
          PostOrVideoComment.deleteMany({ postId: post._id }),
          LikeHistoryOfpostOrvideoComment.deleteMany({ postId: post._id }),
          HashTagUsageHistory.deleteMany({ postId: post._id }),
          Report.deleteMany({ postId: post._id }),
          Notification.deleteMany({ $or: [{ otherUserId: post?.userId }, { userId: post?.userId }] }),
          Post.deleteOne({ _id: post._id }),
        ]);
      });
    }

    for (const chatRequest of chatRequests) {
      if (chatRequest?.image) {
        await deleteFromStorage(chatRequest?.image);
      }

      if (chatRequest?.audio) {
        await deleteFromStorage(chatRequest?.audio);
      }
    }

    for (const chat of chats) {
      if (chat?.image) {
        await deleteFromStorage(chat?.image);
      }

      if (chat?.audio) {
        await deleteFromStorage(chat?.audio);
      }
    }

    for (const verificationRequest of verificationRequests) {
      if (verificationRequest?.profileSelfie) {
        await deleteFromStorage(verificationRequest?.profileSelfie);
      }

      if (verificationRequest?.document) {
        await deleteFromStorage(verificationRequest?.document);
      }

      await VerificationRequest.deleteMany({ userId: user?._id });
    }

    if (reports.length > 0) {
      await reports.map(async (report) => {
        if (report.videoId !== null) {
          const video = await Video.findById(report.videoId);

          if (video?.videoImage) {
            await deleteFromStorage(video?.videoImage);
          }

          if (video?.videoUrl) {
            await deleteFromStorage(video?.videoUrl);
          }

          await Promise.all([
            LikeHistoryOfPostOrVideo.deleteMany({ videoId: video._id }),
            PostOrVideoComment.deleteMany({ videoId: video._id }),
            LikeHistoryOfpostOrvideoComment.deleteMany(),
            WatchHistory.deleteMany({ videoId: video._id }),
            HashTagUsageHistory.deleteMany({ videoId: video._id }),
            Notification.deleteMany({ otherUserId: video?.userId }),
          ]);

          await Video.deleteOne({ _id: video._id });
        }

        if (report.postId !== null) {
          const post = await Post.findById(report?.postId);

          if (post?.mainPostImage) {
            await deleteFromStorage(post?.mainPostImage);
          }

          if (post.postImage.length > 0) {
            for (let imageObj of post?.postImage) {
              const imageUrl = imageObj.url; // Extract URL from object

              if (imageUrl) {
                await deleteFromStorage(imageUrl);
              }
            }
          }

          await Promise.all([
            LikeHistoryOfPostOrVideo.deleteMany({ postId: post._id }),
            PostOrVideoComment.deleteMany({ postId: post._id }),
            LikeHistoryOfpostOrvideoComment.deleteMany({ postId: post._id }),
            HashTagUsageHistory.deleteMany({ postId: post._id }),
            Notification.deleteMany({ $or: [{ otherUserId: post?.userId }, { userId: post?.userId }] }),
          ]);

          await Post.deleteOne({ _id: post?._id });
        }
      });
    }

    await Promise.all([
      ChatRequestTopic.deleteMany({ $or: [{ senderUserId: user?._id }, { receiverUserId: user?._id }] }),
      ChatRequest.deleteMany({ senderUserId: user?._id }),
      ChatTopic.deleteMany({ $or: [{ senderUserId: user?._id }, { receiverUserId: user?._id }] }),
      Chat.deleteMany({ senderUserId: user?._id }),
      Complaint.deleteMany({ userId: user?._id }),
      FollowerFollowing.deleteMany({ $or: [{ fromUserId: user?._id }, { toUserId: user?._id }] }),
      HashTagUsageHistory.deleteMany({ userId: user._id }),
      History.deleteMany({ $or: [{ userId: user?._id }, { otherUserId: user?._id }] }),
      LikeHistoryOfPostOrVideo.deleteMany({ userId: user?._id }),
      LikeHistoryOfpostOrvideoComment.deleteMany({ userId: user?._id }),
      Notification.deleteMany({ $or: [{ otherUserId: user?._id }, { userId: user?._id }] }),
      Post.deleteMany({ userId: user?._id }),
      PostOrVideoComment.deleteMany({ userId: user?._id }),
      Report.deleteMany({ $or: [{ userId: user?._id }, { toUserId: user?._id }] }),
      SearchHistory.deleteMany({ userId: user?._id }),
      SongFavorite.deleteMany({ userId: user?._id }),
      VerificationRequest.deleteMany({ userId: user?._id }),
      Video.deleteMany({ userId: user?._id }),
      WatchHistory.deleteMany({ userId: user?._id }),
      WithdrawRequest.deleteMany({ userId: user?._id }),
      LiveHistory.deleteMany({ userId: user?._id }),
    ]);

    await User.deleteOne({ _id: user?._id });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//verify username ( always be unique )
exports.validateUsername = async (req, res) => {
  try {
    const newUsername = req.query.userName.trim();

    if (!req.query.userId || !newUsername) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const [user, existingUser] = await Promise.all([User.findOne({ _id: req.query.userId }), User.findOne({ userName: newUsername.trim() })]);

    if (!user) {
      return res.status(200).json({ status: false, message: "User not found." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "You are blocked by the admin." });
    }

    if (existingUser && existingUser._id.toString() !== user._id.toString()) {
      return res.status(200).json({ status: false, message: "This username is already taken by another user." });
    }

    return res.status(200).json({
      status: true,
      message: "Username is valid and available.",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

//generate caption/hashTag
exports.generateMediaTags = async (req, res) => {
  const { contentUrl } = req.query;

  try {
    if (!contentUrl) {
      return res.status(400).json({
        status: false,
        message: "Missing 'contentUrl' in request query",
      });
    }

    const openAIKey = settingJSON.openAIKey;

    const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAIKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        max_tokens: 300,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Generate a user-attractive caption and exactly 5 relevant hashtags for this image. 
Output format:
Caption: <your caption>
Hashtags: #tag1 #tag2 #tag3 #tag4 #tag5`,
              },
              {
                type: "image_url",
                image_url: {
                  url: contentUrl,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!openaiRes.ok) {
      const error = await openaiRes.text();
      await deleteFromStorage(contentUrl);
      throw new Error(`OpenAI API Error: ${error}`);
    }

    const data = await openaiRes.json();
    const fullText = data.choices?.[0]?.message?.content?.trim();

    if (!fullText) {
      await deleteFromStorage(contentUrl);
      return res.status(500).json({
        status: false,
        message: "OpenAI returned no content",
      });
    }

    const lines = fullText.split("\n").filter(Boolean);

    // Extract caption: from first line or the one starting with "Caption:"
    const captionLineRaw = lines.find((line) => line.toLowerCase().startsWith("caption:")) || lines[0];
    const captionLine = captionLineRaw
      .replace(/^Caption:\s*/i, "")
      .replace(/^["“”']|["“”']$/g, "")
      .trim();

    // Extract all hashtags from all lines
    const allHashtags = fullText.match(/#\w+/g) || [];
    const uniqueHashtags = [...new Set(allHashtags.map((tag) => tag.replace(/[”"'.,;!?]+$/, "")))];

    console.log("Caption:", captionLine);
    console.log("Hashtags:", uniqueHashtags);

    res.status(200).json({
      status: true,
      message: "Caption and hashtags generated successfully.",
      caption: captionLine,
      hashtags: uniqueHashtags,
    });
  } catch (err) {
    console.error("Error generating caption:", err);
    if (contentUrl) await deleteFromStorage(contentUrl);

    res.status(500).json({
      status: false,
      message: "An error occurred while generating caption and hashtags.",
      error: err.message,
    });
  }
};

//user login and sign up ( web )
exports.signInOrRegister = async (req, res) => {
  try {
    if (!req.body.identity || req.body.loginType === undefined || !req.body.fcmToken) {
      if (req.file) deleteFile(req.file);
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!!" });
    }

    let userQuery;

    const loginType = Number(req?.body?.loginType);

    if (loginType === 1) {
      if (!req.body.mobileNumber) {
        return res.status(200).json({ status: false, message: "mobileNumber must be required." });
      }

      const inputNum2 = req.body.mobileNumber.toString().trim();
      const numDigits2 = inputNum2.replace(/[^0-9]/g, "");
      const tenDigits2 = numDigits2.length >= 10 ? numDigits2.slice(-10) : numDigits2;
      userQuery = await User.findOne({
        $or: [
          { mobileNumber: inputNum2 },
          ...(numDigits2 ? [{ mobileNumber: `+${numDigits2}` }, { mobileNumber: numDigits2 }] : []),
          ...(tenDigits2.length >= 7 ? [{ mobileNumber: { $regex: `${tenDigits2}\\s*$` } }] : []),
        ],
      });
    } else if (loginType === 2) {
      if (!req.body.email) {
        return res.status(200).json({ status: false, message: "email must be required." });
      }

      userQuery = await User.findOne({ email: req?.body?.email?.trim() });
    } else {
      if (req.file) deleteFile(req.file);
      return res.status(200).json({ status: false, message: "loginType must be passed valid." });
    }

    const user = userQuery;

    if (user) {
      console.log("User is already exist ............");

      if (user.isBlock) {
        return res.status(200).json({ status: false, message: "You are blocked by the admin." });
      }

      user.fcmToken = req.body.fcmToken ? req.body.fcmToken : user.fcmToken;
      user.lastlogin = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });

      return res.status(200).json({
        status: true,
        message: "The user has successfully logged in.",
        user: user,
        signUp: false,
      });
    } else {
      console.log("User signup:    ");

      const uniqueId = generateHistoryUniqueId();
      const bonusCoins = settingJSON.loginBonus ? settingJSON.loginBonus : 5000;

      const newUser = new User();
      newUser.date = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
      newUser.coin = bonusCoins;

      const user = await userFunction(newUser, req);

      res.status(200).json({
        status: true,
        message: "A new user has registered an account.",
        signUp: true,
        user: user,
      });

      await History.create({
        otherUserId: newUser._id,
        coin: bonusCoins,
        uniqueId: uniqueId,
        type: 5,
        date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
      });

      if (user.fcmToken && user.fcmToken !== null) {
        const adminPromise = await admin;

        const payload = {
          token: user.fcmToken,
          notification: {
            title: "🎁 Welcome Bonus! 🎁",
            body: "✨ Congratulations! You have received a login bonus. Thank you for joining us.",
          },
          data: {
            type: "LOGINBONUS",
          },
        };

        adminPromise
          .messaging()
          .send(payload)
          .then((response) => {
            console.log("Successfully sent with response: ", response);
          })
          .catch((error) => {
            console.log("Error sending message: ", error);
          });
      }

      if (req?.file) {
        const userImage = `${process.env.baseURL}${req?.file?.path}`;

        const checks = [];
        if (settingJSON.postBanned.includes("1")) checks.push("nudity-2.1");
        if (settingJSON.postBanned.includes("2")) checks.push("offensive");
        if (settingJSON.postBanned.includes("3")) checks.push("violence");
        if (settingJSON.postBanned.includes("4")) checks.push("gore-2.0");
        if (settingJSON.postBanned.includes("5")) checks.push("weapon");
        if (settingJSON.postBanned.includes("6")) checks.push("tobacco");
        if (settingJSON.postBanned.includes("7")) checks.push("recreational_drug,medical");
        if (settingJSON.postBanned.includes("8")) checks.push("gambling");
        if (settingJSON.postBanned.includes("9")) checks.push("alcohol");
        if (settingJSON.postBanned.includes("10")) checks.push("money");
        if (settingJSON.postBanned.includes("11")) checks.push("self-harm");

        console.log("Checks for user image moderation =====================================", checks);

        if (checks.length > 0 && userImage) {
          try {
            const response = await axios.get("https://api.sightengine.com/1.0/check.json", {
              params: {
                url: userImage,
                models: checks.join(","),
                api_user: settingJSON?.sightengineUser,
                api_secret: settingJSON?.sightengineSecret,
              },
            });

            const result = response.data;
            console.log("Image moderation result for user profile image: ", userImage, ":", result);

            let isBanned = false;

            for (const check of checks) {
              if (
                check === "nudity-2.1" &&
                (result.nudity?.sexual_activity > 0.7 ||
                  result.nudity?.sexual_display > 0.7 ||
                  result.nudity?.erotica > 0.7 ||
                  result.nudity?.very_suggestive > 0.7 ||
                  result.nudity?.suggestive > 0.7 ||
                  result.nudity?.mildly_suggestive > 0.7)
              ) {
                isBanned = true;
              }

              if (check === "offensive" && result.offensive?.prob > 0.7) isBanned = true;
              if (check === "violence" && result.violence?.prob > 0.7) isBanned = true;
              if (check === "gore-2.0" && result.gore?.prob > 0.7) isBanned = true;
              if (check === "weapon" && result.weapon?.prob > 0.7) isBanned = true;
              if (check === "tobacco" && result.tobacco?.prob > 0.7) isBanned = true;
              if (check === "recreational_drug,medical" && result.drugs?.prob > 0.7) isBanned = true;
              if (check === "gambling" && result.gambling?.prob > 0.7) isBanned = true;
              if (check === "alcohol" && result.alcohol?.prob > 0.7) isBanned = true;
              if (check === "money" && result.money?.prob > 0.7) isBanned = true;
              if (check === "self-harm" && result.selfharm?.prob > 0.7) isBanned = true;
            }

            await User.updateOne(
              { _id: user._id }, //
              { isProfileImageBanned: isBanned },
            );

            console.log(`Image ${userImage} isBanned for user profile image:: ${isBanned}`);

            if (isBanned && user?.fcmToken !== null) {
              const adminPromise = await admin;

              const payload = {
                token: user?.fcmToken,
                notification: {
                  title: "🚫 Profile Picture Policy Violation 🚫",
                  body: "The profile picture you updated doesn’t follow our guidelines. Please upload a compliant image to ensure uninterrupted access. Thank you for your cooperation! 🙏",
                },
                data: {
                  type: "PROFILE_PICTURE_BANNED",
                },
              };

              try {
                if (isBanned) {
                  const response = await adminPromise.messaging().send(payload);
                  console.log("Successfully sent notification: ", response);
                } else {
                  console.log("Profile picture not banned");
                }
              } catch (error) {
                console.error("Error sending notification: ", error);
              }
            }
          } catch (error) {
            console.log(`Error processing user profile image: ${userImage}:`, error.response?.data || error.message);
          }
        } else {
          console.log("No checks selected or no image URL provided.");
        }
      }
    }
  } catch (error) {
    if (req.file) deleteFile(req.file);
    console.log(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Sever Error" });
  }
};

//retrieves users sorted by followers ( web )
exports.getUsersByFollowers = async (req, res) => {
  try {
    const start = req.query.start ? parseInt(req.query.start) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;

    const usersWithFollowers = await FollowerFollowing.aggregate([
      {
        $group: {
          _id: "$toUserId",
          followersCount: { $sum: 1 },
        },
      },
      { $sort: { followersCount: -1 } },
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
              },
            },
          ],
          as: "user",
        },
      },
      { $unwind: "$user" },
      // { $match: { "user.isFake": false } },
      {
        $project: {
          _id: "$user._id",
          name: "$user.name",
          userName: "$user.userName",
          image: "$user.image",
        },
      },
      { $skip: (start - 1) * limit },
      { $limit: limit },
    ]);

    return res.status(200).json({
      status: true,
      message: "Users sorted by followers retrieved!",
      data: usersWithFollowers,
    });
  } catch (error) {
    console.error("Error in getUsersByFollowers:", error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get user profile with total count of followers, total count of following and total count of videos and posts's likes (for guest user who is not login) ( web )
exports.getUserProfileByGuest = async (req, res, next) => {
  try {
    if (!req.query.userId || !req.query.toUserId) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const userId = new mongoose.Types.ObjectId(req.query.userId);

    const [user, totalFollowers, totalFollowing, totalLikesOfVideoPost] = await Promise.all([
      User.findOne({ _id: userId }).lean(),
      FollowerFollowing.countDocuments({ toUserId: userId }),
      FollowerFollowing.countDocuments({ fromUserId: userId }),
      LikeHistoryOfPostOrVideo.countDocuments({ uploaderId: userId }),
    ]);

    const userProfileData = {
      user: {
        name: user?.name,
        userName: user?.userName,
        bio: user?.bio,
        gender: user?.gender,
        image: user?.image,
        countryFlagImage: user?.countryFlagImage,
        country: user?.country,
        isVerified: user?.isVerified,
        isFollow: false,
        isFake: user?.isFake,
        isProfileImageBanned: user?.isProfileImageBanned,
        _id: user?._id,
      },
      totalFollowers,
      totalFollowing,
      totalLikesOfVideoPost,
    };

    if (!user) {
      return res.status(200).json({ status: false, message: "User does not found." });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    return res.status(200).json({
      status: true,
      message: "Retrieve the profile information.",
      userProfileData: userProfileData,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

// Get popular users sorted by receivedGift / receivedCoin / coin / rewards
exports.getPopularUsers = async (req, res) => {
  try {
    const start = req.query.start ? parseInt(req.query.start) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;

    const users = await User.find({ isBlock: false })
      .sort({ receivedCoin: -1, receivedGift: -1, coin: -1, createdAt: -1 })
      .skip((start - 1) * limit)
      .limit(limit)
      .select("_id name userName image isVerified isFake coin receivedCoin receivedGift country countryFlagImage isLive isOnline totalFollowers");

    return res.status(200).json({
      status: true,
      message: "Popular users retrieved successfully.",
      data: users,
    });
  } catch (error) {
    console.log("Error in getPopularUsers:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

// Get list of distinct countries from all registered users and streamers
exports.getUserCountries = async (req, res) => {
  try {
    const countries = await User.aggregate([
      {
        $match: {
          isBlock: false,
          country: { $exists: true, $nin: ["", null] },
        },
      },
      {
        $group: {
          _id: "$country",
          country: { $first: "$country" },
          countryFlagImage: { $first: "$countryFlagImage" },
          totalUsers: { $sum: 1 },
          hasLive: { $max: "$isLive" },
        },
      },
      {
        $sort: { hasLive: -1, totalUsers: -1, country: 1 },
      },
    ]);

    return res.status(200).json({
      status: true,
      message: "Countries retrieved successfully.",
      data: countries,
    });
  } catch (error) {
    console.log("Error in getUserCountries:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

// Reset Allen coins and delete comments
exports.resetAllenCoinsAndComments = async (req, res) => {
  try {
    const allenId = new mongoose.Types.ObjectId("6ae0436f1d64bc9a3a8c4655");

    // 1. Delete all comments
    const delComments = await PostOrVideoComment.deleteMany({});

    // 2. Reset Allen coins
    await User.updateOne(
      { _id: allenId },
      {
        $set: {
          coin: 0,
          receivedCoin: 0,
          purchasedCoin: 0,
          receivedGift: 0,
          totalWithdrawalCoin: 0,
          totalWithdrawalAmount: 0,
        },
      }
    );

    // 3. Clear coin histories
    await History.deleteMany({});

    const allen = await User.findById(allenId).select("name userName coin receivedCoin receivedGift");

    return res.status(200).json({
      status: true,
      message: "Allen coins reset to 0 and all comments deleted successfully.",
      deletedComments: delComments.deletedCount,
      allen,
    });
  } catch (error) {
    console.log("Error in resetAllenCoinsAndComments:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

// Activate VIP membership using user's coins
exports.activateVip = async (req, res) => {
  try {
    const { userId, tier = "VIP", durationDays = 30 } = req.body;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(200).json({ status: false, message: "Valid userId is required." });
    }

    const tierConfig = {
      VIP: { coinCost: 1000, days: 30 },
      SVIP: { coinCost: 3000, days: 30 },
      VVIP: { coinCost: 5000, days: 30 },
    };

    const normalizedTier = String(tier).toUpperCase();
    const selectedPlan = tierConfig[normalizedTier] || tierConfig.VIP;
    const days = Number(durationDays) > 0 ? Number(durationDays) : selectedPlan.days;

    // Atomic balance check & deduction
    const updatedUser = await User.findOneAndUpdate(
      { _id: userId, coin: { $gte: selectedPlan.coinCost } },
      {
        $inc: { coin: -selectedPlan.coinCost },
        $set: {
          isVip: true,
          vipTier: normalizedTier,
          vipExpiry: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        },
      },
      { new: true }
    ).lean();

    if (!updatedUser) {
      const existing = await User.findById(userId).select("coin").lean();
      if (!existing) {
        return res.status(200).json({ status: false, message: "User not found." });
      }
      return res.status(200).json({
        status: false,
        message: `Insufficient coins. ${normalizedTier} requires ${selectedPlan.coinCost} coins (You have ${existing.coin || 0}).`,
      });
    }

    await History.create({
      userId: updatedUser._id,
      coin: selectedPlan.coinCost,
      uniqueId: generateHistoryUniqueId(),
      type: 7,
      reason: `Activated ${normalizedTier} (${days} days)`,
      date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
    });

    return res.status(200).json({
      status: true,
      message: `${normalizedTier} activated successfully for ${days} days!`,
      data: {
        isVip: updatedUser.isVip,
        vipTier: updatedUser.vipTier,
        vipExpiry: updatedUser.vipExpiry,
        coin: updatedUser.coin,
      },
    });
  } catch (error) {
    console.log("Error in activateVip:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

// Agent actions: add_host, apply_agent, invite_agency, diamond_agent
exports.agentAction = async (req, res) => {
  try {
    const { userId, action, targetUniqueId, agencyCode } = req.body;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(200).json({ status: false, message: "Valid userId is required." });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(200).json({ status: false, message: "User not found." });
    }

    if (!user.agencyCode) {
      user.agencyCode = `AG${(user.uniqueId || user._id.toString().slice(-6)).toUpperCase()}`;
    }

    const act = String(action || "").trim().toLowerCase();

    if (act === "add_host") {
      const cleanTarget = String(targetUniqueId || "").trim();
      if (!cleanTarget) {
        return res.status(200).json({ status: false, message: "Please enter Host Unique ID." });
      }
      const hostUser = await User.findOne({ uniqueId: cleanTarget }).select("_id name uniqueId").lean();
      if (!hostUser) {
        return res.status(200).json({ status: false, message: `No user found with ID ${cleanTarget}.` });
      }
      if (hostUser._id.toString() === user._id.toString()) {
        return res.status(200).json({ status: false, message: "You cannot add yourself as a host." });
      }
      if (!user.hostList.some((id) => id.toString() === hostUser._id.toString())) {
        user.hostList.push(hostUser._id);
      }
      if (!user.agentRole) user.agentRole = "agent";
      await user.save();

      return res.status(200).json({
        status: true,
        message: `Host ${hostUser.name || cleanTarget} added successfully.`,
        data: { agencyCode: user.agencyCode, agentRole: user.agentRole, hostCount: user.hostList.length },
      });
    } else if (act === "invite_agency") {
      const code = String(agencyCode || "").trim();
      if (!code) {
        return res.status(200).json({
          status: true,
          message: "Your agency invite code is ready.",
          data: { agencyCode: user.agencyCode, agentRole: user.agentRole || "agent", hostCount: user.hostList.length },
        });
      }
      user.invitedByAgencyCode = code;
      await user.save();
      return res.status(200).json({
        status: true,
        message: `Joined agency with code ${code}.`,
        data: { agencyCode: user.agencyCode, invitedByAgencyCode: code, agentRole: user.agentRole },
      });
    } else if (act === "diamond_agent") {
      user.agentRole = "diamond_agent";
      await user.save();
      return res.status(200).json({
        status: true,
        message: "Diamond Agent status activated!",
        data: { agencyCode: user.agencyCode, agentRole: user.agentRole, hostCount: user.hostList.length },
      });
    } else {
      // status / apply_agent
      if (!user.agentRole) user.agentRole = "agent";
      await user.save();
      return res.status(200).json({
        status: true,
        message: "Agent profile retrieved.",
        data: {
          agencyCode: user.agencyCode,
          agentRole: user.agentRole,
          invitedByAgencyCode: user.invitedByAgencyCode || "",
          hostCount: user.hostList.length,
        },
      });
    }
  } catch (error) {
    console.log("Error in agentAction:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};

