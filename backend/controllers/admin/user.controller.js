const User = require("../../models/user.model");

//generateUniqueId
const { generateUniqueId } = require("../../util/generateUniqueId");
const { generateHistoryUniqueId } = require("../../util/generateHistoryUniqueId");

//import model
const SearchHistory = require("../../models/searchHistory.model");
const Notification = require("../../models/notification.model");
const ChatTopic = require("../../models/chatTopic.model");
const Chat = require("../../models/chat.model");
const FollowerFollowing = require("../../models/followerFollowing.model");
const Video = require("../../models/video.model");
const Post = require("../../models/post.model");
const PostOrVideoComment = require("../../models/postOrvideoComment.model");
const LikeHistoryOfpostOrvideo = require("../../models/likeHistoryOfpostOrvideo.model");
const LikeHistoryOfpostOrvideoComment = require("../../models/likeHistoryOfpostOrvideoComment.model");
const Report = require("../../models/report.model");
const HashTagUsageHistory = require("../../models/hashTagUsageHistory.model");
const WatchHistory = require("../../models/watchHistory.model");
const Complaint = require("../../models/complaint.model");
const WithdrawRequest = require("../../models/withDrawRequest.model");
const VerificationRequest = require("../../models/verificationRequest.model");
const History = require("../../models/history.model");
const SongFavorite = require("../../models/songFavorite.model");
const LiveHistory = require("../../models/liveHistory.model");
const ChatRequestTopic = require("../../models/chatRequestTopic.model");
const ChatRequest = require("../../models/chatRequest.model");
const Livevideo = require("../../models/livevideo.model");
const Story = require("../../models/story.model");
const StoryView = require("../../models/storyView.model");
const StoryReaction = require("../../models/storyReaction.model");

//mongoose
const mongoose = require("mongoose");

//deleteFromStorage
const { deleteFromStorage } = require("../../util/storageHelper");

//private key
const admin = require("../../util/privateKey");

//create user
exports.fakeUser = async (req, res) => {
  try {
    if (!req.body.name || !req.body.userName || !req.body.email || !req.body.gender || !req.body.age || !req.body.mobileNumber || !req.body.country || !req.body.image) {
      if (req.body.image) {
        await deleteFromStorage(req.body.image);
      }

      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const user = new User();
    user.name = req?.body?.name;
    user.userName = req?.body?.userName;
    user.email = req?.body?.email;
    user.gender = req?.body?.gender;
    user.age = req?.body?.age;
    user.bio = req?.body?.bio;
    user.mobileNumber = req?.body?.mobileNumber;
    user.countryFlagImage = req?.body?.countryFlagImage;
    user.country = req?.body?.country;
    user.isFake = true;
    user.image = req.body.image ? req?.body?.image : "";

    const [uniqueId, currentDate] = await Promise.all([generateUniqueId(), new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })]);

    user.uniqueId = uniqueId;
    user.date = currentDate;
    await user.save();

    return res.status(200).json({
      status: true,
      message: "User has been created by the user.",
      data: user,
    });
  } catch (error) {
    if (req.body.image) {
      await deleteFromStorage(req.body.image);
    }

    console.log(error);
    return res.status(500).json({
      status: false,
      message: error.message || "Internal Server Error",
    });
  }
};

//update profile of the user
exports.updateUser = async (req, res) => {
  try {
    if (!req.query.userId) {
      if (req.body.image) {
        await deleteFromStorage(req.body.image);
      }

      return res.status(200).json({ status: false, message: "userId must be requried." });
    }

    const user = await User.findOne({ _id: req.query.userId, isFake: true });
    if (!user) {
      if (req.body.image) {
        await deleteFromStorage(req.body.image);
      }

      return res.status(200).json({ status: false, message: "user does not found!" });
    }

    if (user.isBlock) {
      if (req.body.image) {
        await deleteFromStorage(req.body.image);
      }

      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    if (req.body.image) {
      await deleteFromStorage(user?.image);

      user.image = req?.body?.image ? req?.body?.image : user.image;
    }

    user.name = req.body.name ? req.body.name : user.name;
    user.email = req.body.email ? req.body.email : user.email;
    user.userName = req.body.userName ? req.body.userName : user.userName;
    user.mobileNumber = req.body.mobileNumber ? req.body.mobileNumber : user.mobileNumber;
    user.gender = req.body.gender ? req.body.gender : user.gender;
    user.age = req.body.age ? req.body.age : user.age;
    user.country = req.body.country ? req.body.country : user.country;
    await user.save();

    return res.status(200).json({ status: true, message: "Update profile of the user by the admin.", data: user });
  } catch (error) {
    if (req.body.image) {
      await deleteFromStorage(req.body.image);
    }

    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get users (who is added by admin or real)
exports.getUsers = async (req, res) => {
  try {
    const { startDate, endDate, type, search, isBlock, gender, verified, country } = req.query;

    if (!startDate || !endDate || !type) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details!" });
    }

    const start = req.query.start ? parseInt(req.query.start) : 1;
    const limit = req.query.limit ? parseInt(req.query.limit) : 20;

    let dateFilterQuery = {};
    if (startDate !== "All" && endDate !== "All") {
      const sDate = new Date(startDate);
      const eDate = new Date(endDate);
      eDate.setHours(23, 59, 59, 999);

      dateFilterQuery = { createdAt: { $gte: sDate, $lte: eDate } };
    }

    let searchQuery = {};
    if (search && search !== "undefined") {
      const regex = new RegExp(search, "i");
      searchQuery = {
        $or: [{ name: regex }, { userName: regex }, { uniqueId: regex }, { email: regex }],
      };
    }

    let typeQuery = {};
    if (type === "realUser") typeQuery = { isFake: false };
    else if (type === "fakeUser") typeQuery = { isFake: true };
    else if (type === "verifiedUser") typeQuery = { isVerified: true };
    else {
      return res.status(200).json({
        status: false,
        message: "type must be passed valid.",
      });
    }

    let filterQuery = {};

    if (isBlock === "true") {
      filterQuery.isBlock = true;
    } else if (isBlock === "false") {
      filterQuery.isBlock = false;
    }

    if (gender && gender !== "All") {
      filterQuery.gender = gender;
    }

    if (verified === "true") {
      filterQuery.isVerified = true;
    } else if (verified === "false") {
      filterQuery.isVerified = false;
    }

    if (country && country !== "All") {
      filterQuery.country = new RegExp(`^${country.trim()}$`, "i");
    }

    const finalQuery = {
      ...dateFilterQuery,
      ...searchQuery,
      ...typeQuery,
      ...filterQuery,
    };

    let totalUsersPromise;
    let usersPromise;

    totalUsersPromise = User.countDocuments(finalQuery);

    usersPromise = User.find(finalQuery)
      .select("name userName coin image email country loginType ipAddress gender age uniqueId isBlock isFake isVerified createdAt lastlogin")
      .sort({ createdAt: -1 })
      .skip((start - 1) * limit)
      .limit(limit)
      .lean();

    const [totalUsers, users] = await Promise.all([totalUsersPromise, usersPromise]);

    return res.status(200).json({
      status: true,
      message: "Users retrieved successfully!",
      total: totalUsers,
      data: users,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//handle block of the users (multiple or single)
exports.isBlock = async (req, res) => {
  try {
    const userIds = req.query.userId.split(",");

    const users = await User.find({ _id: { $in: userIds } });

    if (users.length !== userIds.length) {
      return res.status(200).json({ status: false, message: "Oops ! Not all users found." });
    }

    for (const user of users) {
      user.isBlock = !user.isBlock;
      await user.save();
    }

    return res.status(200).json({ status: true, message: "block of the user handled by admin.", data: users });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//delete the users (multiple or single)
exports.deleteUsers = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "userId must be required!" });
    }

    const userId = new mongoose.Types.ObjectId(req.query.userId);

    const user = await User.findOne({ _id: userId });
    if (!user) {
      return res.status(200).json({ status: false, message: "No users found with the provided ID." });
    }

    res.status(200).json({ status: true, message: "User have been deleted by the admin." });

    if (user?.image) {
      await deleteFromStorage(user?.image);
    }

    const [fakeLiveVideoDelete, videosToDelete, postsToDelete, chatRequests, chats, verificationRequests, reports, stories] = await Promise.all([
      Livevideo.find({ userId: user?._id }),
      Video.find({ userId: user?._id }),
      Post.find({ userId: user?._id }),
      ChatRequest.find({ senderUserId: user?._id }),
      Chat.find({ senderUserId: user?._id }),
      VerificationRequest.find({ userId: user?._id }),
      Report.find({ $or: [{ userId: user?._id }, { toUserId: user?._id }] }),
      Story.find({ user: user?._id }),
    ]);

    for (const story of stories) {
      if (story.mediaImageUrl) {
        deleteFromStorage(story.mediaImageUrl);
      }

      if (story.mediaVideoUrl) {
        deleteFromStorage(story.mediaVideoUrl);
      }

      await Promise.all([StoryReaction.deleteMany({ storyId: story._id }), StoryView.deleteMany({ storyId: story._id }), Story.deleteOne({ _id: story._id })]);
    }

    await fakeLiveVideoDelete.map(async (video) => {
      if (video?.videoImage) {
        await deleteFromStorage(video?.videoImage);
      }

      if (video?.videoUrl) {
        await deleteFromStorage(video?.videoUrl);
      }
    });

    await videosToDelete.map(async (video) => {
      if (video?.videoImage) {
        await deleteFromStorage(video?.videoImage);
      }

      if (video?.videoUrl) {
        await deleteFromStorage(video?.videoUrl);
      }

      await Promise.all([
        LikeHistoryOfpostOrvideo.deleteMany({ videoId: video._id }),
        PostOrVideoComment.deleteMany({ videoId: video._id }),
        LikeHistoryOfpostOrvideoComment.deleteMany({ videoId: video._id }),
        WatchHistory.deleteMany({ videoId: video._id }),
        HashTagUsageHistory.deleteMany({ videoId: video._id }),
        Notification.deleteMany({ $or: [{ otherUserId: video?.userId }, { userId: video?.userId }] }),
        Report.deleteMany({ videoId: video._id }),
        Video.deleteOne({ _id: video._id }),
      ]);
    });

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
        LikeHistoryOfpostOrvideo.deleteMany({ postId: post._id }),
        PostOrVideoComment.deleteMany({ postId: post._id }),
        LikeHistoryOfpostOrvideoComment.deleteMany({ postId: post._id }),
        HashTagUsageHistory.deleteMany({ postId: post._id }),
        Report.deleteMany({ postId: post._id }),
        Notification.deleteMany({ $or: [{ otherUserId: post?.userId }, { userId: post?.userId }] }),
        Post.deleteOne({ _id: post._id }),
      ]);
    });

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
            LikeHistoryOfpostOrvideo.deleteMany({ videoId: video._id }),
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
            LikeHistoryOfpostOrvideo.deleteMany({ postId: post._id }),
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
      LikeHistoryOfpostOrvideo.deleteMany({ userId: user?._id }),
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

    await User.deleteOne({ _id: userId });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ status: false, error: error.message || "Internal Server Error" });
  }
};

//get user profile
exports.getProfile = async (req, res) => {
  try {
    if (!req.query.userId) {
      return res.status(200).json({ status: false, message: "Oops ! Invalid details." });
    }

    const user = await User.findOne({ _id: req.query.userId }).lean();
    if (!user) {
      return res.status(200).json({ status: false, message: "user does not found!" });
    }

    if (user.isBlock) {
      return res.status(200).json({ status: false, message: "you are blocked by the admin." });
    }

    return res.status(200).json({ status: true, message: "profile of the user get by the admin.", data: user });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      status: false,
      error: error.message || "Internal Server Error",
    });
  }
};

// add or deduct user coin
exports.manageUserCoin = async (req, res, next) => {
  try {
    const { userId, coin, action } = req.query;

    if (!userId || !coin || !action) {
      return res.status(200).json({
        status: false,
        message: "userId, coin, and action are required fields.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(200).json({ status: false, message: "Invalid userId." });
    }

    if (!["add", "deduct"].includes(action.trim().toLowerCase())) {
      return res.status(200).json({
        status: false,
        message: "Invalid action. Must be 'add' or 'deduct'.",
      });
    }

    if (isNaN(coin) || coin <= 0) {
      return res.status(200).json({
        status: false,
        message: "Coin must be a positive number.",
      });
    }

    const [uniqueId, user] = await Promise.all([generateHistoryUniqueId(), User.findById(userId).select("_id coin purchasedCoin fcmToken name").lean()]);

    if (!user) {
      return res.status(404).json({
        status: false,
        message: "User not found.",
      });
    }

    let updateQuery = {};

    if (action.trim().toLowerCase() === "add") {
      updateQuery = {
        $inc: {
          coin: coin,
          purchasedCoin: coin,
        },
      };
    } else {
      if (user.coin < coin) {
        return res.status(200).json({
          status: false,
          message: "Insufficient balance to deduct coins.",
        });
      }

      updateQuery = {
        $inc: {
          coin: -coin,
        },
      };
    }

    await Promise.all([
      User.updateOne({ _id: userId }, updateQuery),
      History.create({
        uniqueId: uniqueId,
        type: action.trim().toLowerCase() === "add" ? 6 : 7,
        userId,
        coin: coin,
        date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
      }),
    ]);

    res.status(200).json({
      status: true,
      message: `Successfully ${action.trim().toLowerCase() === "add" ? "added" : "deducted"} ${coin} coins.`,
    });

    if (user?.fcmToken) {
      try {
        const payload = {
          token: user.fcmToken,
          notification: {
            title: actionType === "add" ? "💰 Wallet Credited 🎉" : "💸 Wallet Debited 📉",
            body:
              actionType === "add"
                ? `🪙 ${coinAmount} coins have been successfully credited to your wallet. ✨`
                : `🪙 ${coinAmount} coins have been successfully deducted from your wallet balance. ⚠️`,
          },
          data: {
            type: actionType === "add" ? "COIN_ADDED" : "COIN_DEDUCTED",
            coin: String(coinAmount),
            userId: String(userId),
          },
        };

        const adminPromise = await admin;
        adminPromise
          .messaging()
          .send(payload)
          .then((response) => {
            console.log("Coin notification sent:", response);
          })
          .catch((error) => {
            console.log("FCM notification error:", error);
          });
      } catch (error) {
        console.log("Notification Error:", error);
      }
    }
  } catch (error) {
    console.error("Admin Coin Update Error:", error);
    return res.status(500).json({ status: false, message: "Internal server error.", error: error.message });
  }
};

// update user's uniqueId / ID series (Admin)
exports.updateUserUniqueId = async (req, res) => {
  try {
    const { userId, uniqueId, prefix } = req.body;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(200).json({ status: false, message: "Valid userId is required." });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(200).json({ status: false, message: "User not found." });
    }

    let targetId = String(uniqueId || "").replace(/\D/g, "");
    if (!targetId) {
      const { generateUniqueId } = require("../../util/generateUniqueId");
      targetId = await generateUniqueId(prefix !== undefined ? String(prefix) : null);
    } else {
      if (targetId.length < 4 || targetId.length > 12) {
        return res.status(200).json({ status: false, message: "Unique ID must be 4 to 12 digits." });
      }
      const existing = await User.findOne({ uniqueId: targetId, _id: { $ne: user._id } }).select("_id").lean();
      if (existing) {
        return res.status(200).json({ status: false, message: "This Unique ID is already assigned to another user." });
      }
    }

    user.uniqueId = targetId;
    await user.save();

    return res.status(200).json({
      status: true,
      message: "User Unique ID updated successfully.",
      data: { _id: user._id, uniqueId: user.uniqueId },
    });
  } catch (error) {
    console.error("updateUserUniqueId error:", error);
    return res.status(500).json({ status: false, message: error.message || "Internal Server Error" });
  }
};
