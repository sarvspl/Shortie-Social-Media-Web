///import model
const User = require("./models/user.model");
const ChatTopic = require("./models/chatTopic.model");
const Chat = require("./models/chat.model");
const LiveUser = require("./models/liveUser.model");
const LiveView = require("./models/liveView.model");
const LiveHistory = require("./models/liveHistory.model");
const History = require("./models/history.model");
const FollowerFollowing = require("./models/followerFollowing.model");
const ChatRequestTopic = require("./models/chatRequestTopic.model");
const ChatRequest = require("./models/chatRequest.model");
const TopGifter = require("./models/topGifter.model");
const Gift = require("./models/gift.model");
const Notification = require("./models/notification.model");

//private key
const admin = require("./util/privateKey");

//moment
const moment = require("moment-timezone");

//mongoose
const mongoose = require("mongoose");

//generateHistoryUniqueId
const { generateHistoryUniqueId } = require("./util/generateHistoryUniqueId");

// In-memory maps for multi-live co-host requests and participants
const liveCoHostRequests = new Map(); // liveHistoryId -> Map(userId -> requestData)
const liveCoHostParticipants = new Map(); // liveHistoryId -> Map(userId -> participantData)
const liveRoomJoinedViewers = new Map(); // liveHistoryId -> Set(userId)
const liveRoomMuteState = new Map(); // liveHistoryId -> Map(userId -> boolean)

function recordRoomJoinedViewer(roomId, viewerId) {
  const rid = (roomId || "").toString();
  const uid = (viewerId || "").toString();
  if (!rid || !uid) return 0;
  if (!liveRoomJoinedViewers.has(rid)) {
    liveRoomJoinedViewers.set(rid, new Set());
  }
  const set = liveRoomJoinedViewers.get(rid);
  set.add(uid);
  return set.size;
}

function getRoomJoinedViewerCount(roomId) {
  const rid = (roomId || "").toString();
  return rid && liveRoomJoinedViewers.has(rid) ? liveRoomJoinedViewers.get(rid).size : 0;
}

io.on("connection", async (socket) => {
  console.log("Socket Connection done Client ID: ", socket.id);
  console.log("socket.connected:           ", socket.connected);
  console.log("Current rooms:", socket.rooms);
  console.log("socket.handshake.query", socket.handshake.query);

  const { globalRoom } = socket.handshake.query;
  const id = globalRoom && globalRoom.split(":")[1];
  console.log("socket connected with userId:   ", id);

  if (globalRoom) {
    console.log("Socket connected with userId:", id);

    //check if the socket is already in the room
    if (!socket.rooms.has(globalRoom)) {
      socket.join(globalRoom);
      console.log(`Socket joined room: ${globalRoom}`);
    } else {
      console.log(`Socket is already in room: ${globalRoom}`);
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return socket.emit("error", { message: "Invalid user ID" });
    }

    const user = await User.findById(id).select("_id isOnline").lean();

    if (user) {
      await User.findByIdAndUpdate(user._id, { $set: { isOnline: true } }, { new: true });
    }
  }

  //chat
  socket.on("message", async (data) => {
    try {
      console.log("data in message =====================================  ", data);

      const parseData = typeof data === "string" ? JSON.parse(data) : data;
      console.log("parseData", parseData);

      if (!parseData?.senderUserId || !parseData?.receiverUserId) {
        console.error("Missing senderUserId or receiverUserId in message");
        return;
      }

      const senderIdStr = parseData.senderUserId.toString().trim();
      const receiverIdStr = parseData.receiverUserId.toString().trim();
      const senderObjectId = mongoose.Types.ObjectId.isValid(senderIdStr) ? new mongoose.Types.ObjectId(senderIdStr) : null;
      const receiverObjectId = mongoose.Types.ObjectId.isValid(receiverIdStr) ? new mongoose.Types.ObjectId(receiverIdStr) : null;

      let chatTopic = null;
      if (parseData?.chatTopicId && mongoose.Types.ObjectId.isValid(parseData.chatTopicId)) {
        chatTopic = await ChatTopic.findById(parseData.chatTopicId)
          .populate("senderUserId", "_id name userName image fcmToken isBlock")
          .populate("receiverUserId", "_id name userName image fcmToken isBlock");
      }

      if (!chatTopic && senderObjectId && receiverObjectId) {
        chatTopic = await ChatTopic.findOne({
          $or: [
            { senderUserId: senderObjectId, receiverUserId: receiverObjectId },
            { senderUserId: receiverObjectId, receiverUserId: senderObjectId },
          ],
        })
          .populate("senderUserId", "_id name userName image fcmToken isBlock")
          .populate("receiverUserId", "_id name userName image fcmToken isBlock");
      }

      if (!chatTopic) {
        chatTopic = new ChatTopic({
          senderUserId: senderObjectId || parseData.senderUserId,
          receiverUserId: receiverObjectId || parseData.receiverUserId,
          isAccepted: true,
        });
        await chatTopic.save();
        chatTopic = await ChatTopic.findById(chatTopic._id)
          .populate("senderUserId", "_id name userName image fcmToken isBlock")
          .populate("receiverUserId", "_id name userName image fcmToken isBlock");
      }

      const chat = new Chat({
        senderUserId: senderObjectId || parseData.senderUserId,
        messageType: parseData.messageType || 1,
        message: parseData.message || "",
        image: parseData.image || "",
        audio: parseData.audio || "",
        chatTopicId: chatTopic._id,
        date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
      });

      chatTopic.chatId = chat._id;
      chatTopic.lastChatMessageTime = new Date();
      chatTopic.isAccepted = true;

      const msgTime = new Date();
      await Promise.all([
        chat.save(),
        ChatTopic.findByIdAndUpdate(
          chatTopic._id,
          { $set: { chatId: chat._id, lastChatMessageTime: msgTime, isAccepted: true } },
          { new: true }
        ),
      ]);

      // Build a canonical payload from the saved chat document so both sides
      // get the real _id, createdAt, and messageType — not the stale client data.
      const canonicalPayload = JSON.stringify({
        chatTopicId: chatTopic._id.toString(),
        senderUserId: parseData.senderUserId.toString(),
        receiverUserId: parseData.receiverUserId.toString(),
        messageType: chat.messageType,
        message: chat.message,
        image: chat.image || "",
        audio: chat.audio || "",
        createdAt: chat.createdAt ? chat.createdAt.toISOString() : new Date().toISOString(),
        date: chat.date,
        _id: chat._id.toString(),
        isChatMediaBanned: false,
      });

      // Emit to both sender and receiver rooms for immediate real-time update (single event)
      io.in("globalRoom:" + senderIdStr).emit("message", { data: canonicalPayload, messageId: chat._id });
      io.in("globalRoom:" + receiverIdStr).emit("message", { data: canonicalPayload, messageId: chat._id });

      // FCM push notification
      let receiverUser = null;
      let senderUser = null;
      if (chatTopic.senderUserId && chatTopic.senderUserId._id.toString() === senderIdStr) {
        senderUser = chatTopic.senderUserId;
        receiverUser = chatTopic.receiverUserId;
      } else if (chatTopic.receiverUserId) {
        senderUser = chatTopic.receiverUserId;
        receiverUser = chatTopic.senderUserId;
      }

      if (receiverUser && !receiverUser.isBlock && receiverUser.fcmToken) {
        const adminPromise = await admin;
        let notifBody = "New message";
        if (chat.messageType === 3 || (chat.message && chat.message.includes("Audio"))) {
          notifBody = "Audio";
        } else if (chat.messageType === 2 || (chat.message && chat.message.includes("Image"))) {
          notifBody = "Image";
        } else if (chat.message) {
          notifBody = chat.message.replace(/[\u00F0-\u00FF][\u0080-\u00FF]+/g, '').trim() || chat.message;
        }

        const payload = {
          token: receiverUser.fcmToken,
          notification: {
            title: `${senderUser ? senderUser.name : 'New Message'} sent you a message`,
            body: notifBody,
            image: senderUser?.image || undefined,
          },
          data: {
            type: "CHAT",
            chatTopicId: chatTopic._id ? chatTopic._id.toString() : "",
            senderUserId: senderIdStr,
            message: notifBody,
          },
          android: {
            priority: "high",
            notification: {
              channelId: "chat_notifications_v2",
              sound: "default",
              clickAction: "FLUTTER_NOTIFICATION_CLICK",
            },
          },
        };

        adminPromise
          .messaging()
          .send(payload)
          .then((response) => {
            console.log("Successfully sent notification with response: ", response);
          })
          .catch((error) => {
            console.log("Error sending notification: ", error);
          });
      }
    } catch (err) {
      console.error("Error in message socket event handler:", err);
    }
  });

  //typing indicator
  socket.on("typing", (data) => {
    try {
      const parseData = typeof data === "string" ? JSON.parse(data) : data;
      console.log("typing event data:", parseData);
      if (parseData?.receiverUserId) {
        io.in("globalRoom:" + parseData.receiverUserId.toString()).emit("typing", parseData);
      }
    } catch (err) {
      console.error("Error in typing event handler:", err);
    }
  });

  socket.on("messageRead", async (data) => {
    try {
      console.log("Data in messageRead event:", data);

      const parsedData = JSON.parse(data);
      console.log("Data in messageRead event:", parsedData.messageId);

      const updated = await Chat.findOneAndUpdate({ _id: new mongoose.Types.ObjectId(parsedData.messageId) }, { $set: { isRead: true } }, { new: true });

      if (!updated) {
        console.log(`No message found with ID ${parsedData.messageId}`);
      } else {
        console.log(`Updated isRead to true for message with ID: ${updated._id}`);
      }
    } catch (error) {
      console.error("Error updating messages:", error);
    }
  });

  socket.on("messageRequestRead", async (data) => {
    try {
      console.log("Data in messageRequestRead event:", data);

      const parsedData = JSON.parse(data);
      console.log("Data in messageRequestRead event:", parsedData.messageId);

      const updated = await ChatRequest.findOneAndUpdate({ _id: new mongoose.Types.ObjectId(parsedData.messageId) }, { $set: { isRead: true } }, { new: true });

      if (!updated) {
        console.log(`No message found with ID ${parsedData.messageId}`);
      } else {
        console.log(`Updated isRead to true for message with ID: ${updated._id}`);
      }
    } catch (error) {
      console.error("Error updating messages:", error);
    }
  });

  //live-streaming
  socket.on("liveRoomConnect", async (data) => {
    console.log("liveRoomConnect  connected:   ");

    const parsedData = typeof data === "string" ? JSON.parse(data) : data;
    console.log("liveRoomConnect connected (parsed):   ", parsedData);

    if (parsedData?.liveHistoryId) {
      const roomStr = parsedData.liveHistoryId.toString();
      socket.join(roomStr);
      try {
        // Ensure viewer presence join creates/updates a single LiveView row & persists active view count
        if (!parsedData.isHost && parsedData.userId && (parsedData.action === "join" || parsedData.action === "present")) {
          const viewerIdStr = parsedData.userId.toString();
          if (mongoose.Types.ObjectId.isValid(viewerIdStr) && mongoose.Types.ObjectId.isValid(roomStr)) {
            const [liveUserDoc, liveHistDoc] = await Promise.all([
              LiveUser.findOne({ liveHistoryId: roomStr }).select("_id userId isPkMode pkConfig view").lean(),
              LiveHistory.findById(roomStr).select("userId totalUser").lean(),
            ]);
            const hostUidStr = (liveUserDoc?.userId || liveHistDoc?.userId || "").toString();
            if (hostUidStr !== viewerIdStr) {
              recordRoomJoinedViewer(roomStr, viewerIdStr);
              const userDoc = await User.findById(viewerIdStr).select("name userName image").lean();
              if (userDoc) {
                await LiveView.findOneAndUpdate(
                  { userId: viewerIdStr, liveHistoryId: roomStr },
                  {
                    $set: {
                      userId: viewerIdStr,
                      liveHistoryId: roomStr,
                      name: userDoc.name || userDoc.userName || parsedData.name || "Viewer",
                      userName: userDoc.userName || parsedData.userName || "",
                      image: userDoc.image || parsedData.image || "",
                    },
                  },
                  { upsert: true, new: true }
                ).catch(() => null);
              }
            }
            const rawViewsNow = await LiveView.find({ liveHistoryId: roomStr }).lean();
            const uniqueViewMapNow = new Map();
            rawViewsNow.forEach((v) => {
              const uid = (v?.userId || "").toString();
              if (uid && uid !== hostUidStr && !uniqueViewMapNow.has(uid)) {
                uniqueViewMapNow.set(uid, v);
              }
            });
            const viewCountNow = Math.max(
              uniqueViewMapNow.size,
              getRoomJoinedViewerCount(roomStr),
              liveHistDoc?.totalUser || 0,
              liveUserDoc?.view || 0
            );
            await Promise.all([
              LiveHistory.updateOne({ _id: roomStr }, { $max: { totalUser: viewCountNow } }).catch(() => null),
              LiveUser.updateOne({ liveHistoryId: roomStr }, { $max: { view: viewCountNow } }).catch(() => null),
            ]);
            io.emit("liveUserViewUpdate", {
              liveHistoryId: roomStr,
              userId: hostUidStr,
              host2Id: liveUserDoc?.pkConfig?.host2Id?.toString() || "",
              view: viewCountNow,
            });
          }
        }

        // Sync active viewer count from DB (never inflate LiveUser.view with cumulative/historical max)
        if (parsedData.isHost && (parsedData.action === "pk_sync" || parsedData.action === "host_sync")) {
          if (mongoose.Types.ObjectId.isValid(roomStr)) {
            const [liveUserDoc, rawViews] = await Promise.all([
              LiveUser.findOne({ liveHistoryId: roomStr }).select("userId isPkMode pkConfig view").lean(),
              LiveView.find({ liveHistoryId: roomStr }).lean(),
            ]);
            const hostUidStr = (liveUserDoc?.userId || "").toString();
            const uniqueSet = new Set();
            rawViews.forEach((v) => {
              const uid = (v?.userId || "").toString();
              if (uid && uid !== hostUidStr) uniqueSet.add(uid);
            });
            if (liveUserDoc?.isPkMode && liveUserDoc?.pkConfig?.host2LiveId) {
              const oppRoomId = liveUserDoc.pkConfig.host2LiveId.toString();
              const oppHostId = (liveUserDoc.pkConfig.host2Id || "").toString();
              if (oppRoomId && mongoose.Types.ObjectId.isValid(oppRoomId)) {
                const oppViews = await LiveView.find({ liveHistoryId: oppRoomId }).lean().catch(() => []);
                oppViews.forEach((v) => {
                  const uid = (v?.userId || "").toString();
                  if (uid && uid !== hostUidStr && uid !== oppHostId) uniqueSet.add(uid);
                });
              }
            }
            const activeCount = uniqueSet.size;
            await Promise.all([
              LiveHistory.updateOne({ _id: roomStr }, { $max: { totalUser: activeCount } }).catch(() => null),
              LiveUser.updateOne({ liveHistoryId: roomStr }, { $set: { view: activeCount } }).catch(() => null),
            ]);
            io.emit("liveUserViewUpdate", {
              liveHistoryId: roomStr,
              userId: (liveUserDoc?.userId || parsedData.userId || "").toString(),
              host2Id: liveUserDoc?.pkConfig?.host2Id?.toString() || "",
              view: activeCount,
            });
          }
        }

        const rawListViewers = await LiveView.find({ liveHistoryId: roomStr }).lean();
        const dedupMap = new Map();
        rawListViewers.forEach((v) => {
          const uid = (v?.userId || v?._id || "").toString();
          if (uid && !dedupMap.has(uid)) dedupMap.set(uid, v);
        });
        const viewers = Array.from(dedupMap.values());
        socket.emit("listLiveViewers", viewers);
        const roomIdKey = liveUserInfo.liveHistoryId.toString();
        if (liveRoomMuteState.has(roomIdKey)) {
          socket.emit("roomMuteState", Object.fromEntries(liveRoomMuteState.get(roomIdKey).entries()));
        }
        socket.emit("addView", viewers.length);
      } catch (_) {}
    }
    const sockets = await io.in(globalRoom).fetchSockets();
    sockets?.length ? sockets[0].join(parsedData.liveHistoryId) : console.log("sockets not able to emit");

    io.in(parsedData.liveHistoryId).emit("liveRoomConnect", data);
  });

  socket.on("getLiveHostInfo", async (payload) => {
    try {
      const parsedPayload = JSON.parse(payload);
      const { liveUserObjId, userId } = parsedPayload;

      if (!liveUserObjId) {
        return socket.emit("singleLiveUserResponse", "Missing liveHistoryId or liveUserObjId");
      }

      const objId = new mongoose.Types.ObjectId(liveUserObjId);
      const requestingUserObjId = (userId && mongoose.Types.ObjectId.isValid(userId))
        ? new mongoose.Types.ObjectId(userId)
        : null;

      const pipeline = [
        {
          $match: {
            _id: objId,
          },
        },
        // {
        //   $lookup: {
        //     from: "users",
        //     localField: "userId",
        //     foreignField: "_id",
        //     as: "user",
        //   },
        // },
        // { $unwind: { path: "$user", preserveNullAndEmptyArrays: false } },
        // { $match: { "user.isBlock": false } },
        {
          $lookup: {
            from: "followerfollowings",
            let: { liveUserId: "$userId", requestingUserId: requestingUserObjId },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [{ $eq: ["$toUserId", "$$liveUserId"] }, { $eq: ["$fromUserId", "$$requestingUserId"] }],
                  },
                },
              },
            ],
            as: "isFollow",
          },
        },
        {
          $lookup: {
            from: "followerfollowings",
            let: { host2Id: "$pkConfig.host2Id", requestingUserId: requestingUserObjId },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [{ $eq: ["$toUserId", "$$host2Id"] }, { $eq: ["$fromUserId", "$$requestingUserId"] }],
                  },
                },
              },
            ],
            as: "host2IsFollow",
          },
        },
        {
          $project: {
            _id: 1,
            liveHistoryId: 1,
            view: 1,
            isPkMode: 1,
            pkEndTime: 1,
            userId: 1,
            name: 1,
            userName: 1,
            image: 1,
            countryFlagImage: 1,
            isProfileImageBanned: 1,
            isVerified: 1,
            isFake: 1,
            view: 1,
            host1Channel: "$pkConfig.host1Channel",
            host1Coin: "$pkConfig.host1Details.coin",
            host2Id: "$pkConfig.host2Id",
            host2UniqueId: "$pkConfig.host2UniqueId",
            host2Name: "$pkConfig.host2Name",
            host2userName: "$pkConfig.host2Details.userName",
            host2Image: "$pkConfig.host2Image",
            host2isProfileImageBanned: "$pkConfig.host2Details.isProfileImageBanned",
            host2Coin: "$pkConfig.host2Details.coin",
            host2Channel: "$pkConfig.host2Channel",
            host2LiveId: "$pkConfig.host2LiveId",
            host2ObjId: "$pkConfig.host2ObjId",
            localRank: "$pkConfig.localRank",
            remoteRank: "$pkConfig.remoteRank",
            host2IsFollow: { $gt: [{ $size: "$host2IsFollow" }, 0] },
            isFollow: { $gt: [{ $size: "$isFollow" }, 0] },

            videoImage: { $ifNull: ["$videoImage", ""] },
            videoUrl: { $ifNull: ["$videoUrl", ""] },
            pkPreviewImages: { $ifNull: ["$pkPreviewImages", []] },
            pkMediaSources: { $ifNull: ["$pkMediaSources", []] },
          },
        },
      ];

      const [liveUserInfo] = await LiveUser.aggregate(pipeline);

      if (!liveUserInfo) {
        return socket.emit("getLiveHostInfo", "Live user not found.");
      }

      if (liveUserInfo.isPkMode && liveUserInfo.pkEndTime) {
        liveUserInfo.duration = Math.max(0, Math.round((new Date(liveUserInfo.pkEndTime).getTime() - Date.now()) / 1000));
      }

      socket.emit("getLiveHostInfo", liveUserInfo);

      // Immediately join the live room and provide live viewers list and active view count to connecting socket
      if (liveUserInfo.liveHistoryId) {
        socket.join(liveUserInfo.liveHistoryId.toString());
        const hostUid = (liveUserInfo.userId || "").toString();
        const rawViewers = await LiveView.find({ liveHistoryId: liveUserInfo.liveHistoryId }).lean();
        const viewerMap = new Map();
        rawViewers.forEach((v) => {
          const uid = (v?.userId || "").toString();
          if (uid && uid !== hostUid && !viewerMap.has(uid)) viewerMap.set(uid, v);
        });
        const viewers = Array.from(viewerMap.values());
        let totalCount = viewers.length;
        if (liveUserInfo.isPkMode && liveUserInfo.host2LiveId) {
          try {
            const oppHostUid = (liveUserInfo.host2Id || "").toString();
            const oppViewers = await LiveView.find({ liveHistoryId: liveUserInfo.host2LiveId }).lean();
            const mergedIds = new Set(viewerMap.keys());
            oppViewers.forEach((v) => {
              const uid = (v?.userId || "").toString();
              if (uid && uid !== hostUid && uid !== oppHostUid) mergedIds.add(uid);
            });
            totalCount = mergedIds.size;
          } catch (_) {}
        }
        socket.emit("listLiveViewers", viewers);
        const roomIdKey = liveUserInfo.liveHistoryId.toString();
        if (liveRoomMuteState.has(roomIdKey)) {
          socket.emit("roomMuteState", Object.fromEntries(liveRoomMuteState.get(roomIdKey).entries()));
        }
        socket.emit("addView", Math.max(totalCount, liveUserInfo.view || 0, getRoomJoinedViewerCount(liveUserInfo.liveHistoryId)));
      }
    } catch (err) {
      console.error("Error in getLiveHostInfo:", err);
    }
  });

  socket.on("addView", async (data) => {
    try {
      console.log("data in addView:  ", data);

      const dataOfaddView = typeof data === "string" ? JSON.parse(data) : data;
      console.log("parsed data in addView:  ", dataOfaddView);
      if (!dataOfaddView?.liveHistoryId) return;

      const liveHistoryIdStr = dataOfaddView.liveHistoryId.toString();

      const [sockets, user, liveUser, liveHistoryDoc, pkLiveUser, existLiveView] = await Promise.all([
        io.in(globalRoom).fetchSockets(),
        dataOfaddView.userId ? User.findById(dataOfaddView.userId) : Promise.resolve(null),
        LiveUser.findOne({ liveHistoryId: dataOfaddView.liveHistoryId }),
        LiveHistory.findById(dataOfaddView.liveHistoryId).select("userId totalUser").lean(),
        LiveUser.findOne({ isPkMode: true, liveHistoryId: dataOfaddView.liveHistoryId }).select("pkEndTime pkConfig.host1LiveId pkConfig.host2LiveId pkConfig.host1Id pkConfig.host2Id").lean(),
        dataOfaddView.userId
          ? LiveView.findOne({
              userId: dataOfaddView.userId,
              liveHistoryId: dataOfaddView.liveHistoryId,
            })
          : Promise.resolve(null),
      ]);

      socket.join(liveHistoryIdStr);
      if (sockets?.length) {
        sockets[0].join(liveHistoryIdStr);
      }

      // If PK mode active
      if (pkLiveUser) {
        const duration = pkLiveUser.pkEndTime ? Math.round((new Date(pkLiveUser?.pkEndTime).getTime() - new Date().getTime()) / 1000) : 0;

        const [rankedLiveUser, topGifterHost1, topGifterHost2] = await Promise.all([
          LiveUser.aggregate([{ $match: { _id: pkLiveUser._id } }, { $addFields: { duration } }]),
          TopGifter.findOne({ liveHistoryId: dataOfaddView.liveHistoryId }).select("gifters").populate("gifters.userId", "name image isProfilePicBanned").limit(5).lean(),
          TopGifter.findOne({ liveHistoryId: pkLiveUser.pkConfig.host2LiveId }).select("gifters").populate("gifters.userId", "name image isProfilePicBanned").limit(5).lean(),
        ]);

        if (rankedLiveUser.length > 0) {
          io.in(liveHistoryIdStr).emit("refreshPkRankings", rankedLiveUser[0]);
        }

        const topGiftersHost1 = topGifterHost1?.gifters?.sort((a, b) => b.totalCoins - a.totalCoins)?.slice(0, 5) || [];
        const topGiftersHost2 = topGifterHost2?.gifters?.sort((a, b) => b.totalCoins - a.totalCoins)?.slice(0, 5) || [];

        io.in(liveHistoryIdStr).emit("updateTopGiftContributors", {
          topGiftersHost1,
          topGiftersHost2,
        });
      }

      const hostUserIdStr = (liveUser?.userId || liveHistoryDoc?.userId || "").toString();
      const isHostViewingSelf = hostUserIdStr && dataOfaddView.userId && hostUserIdStr === dataOfaddView.userId.toString();

      if (user && !isHostViewingSelf && dataOfaddView.userId) {
        recordRoomJoinedViewer(liveHistoryIdStr, dataOfaddView.userId.toString());
        await LiveView.findOneAndUpdate(
          { userId: dataOfaddView.userId, liveHistoryId: dataOfaddView.liveHistoryId },
          {
            $set: {
              userId: dataOfaddView.userId,
              liveHistoryId: dataOfaddView.liveHistoryId,
              name: user.name || user.userName || "Viewer",
              userName: user.userName || "",
              image: user.image || "",
            },
          },
          { upsert: true, new: true }
        ).catch(() => null);
      }

      const rawView = await LiveView.find({ liveHistoryId: dataOfaddView.liveHistoryId }).lean();
      const uniqueViewMap = new Map();
      rawView.forEach((v) => {
        const uid = (v?.userId || v?._id || "").toString();
        if (uid && uid !== hostUserIdStr && !uniqueViewMap.has(uid)) {
          uniqueViewMap.set(uid, v);
        }
      });
      let combinedViewers = Array.from(uniqueViewMap.values());
      let totalViewerCount = combinedViewers.length;
      let oppView = [];
      let oppRoom = null;

      let oppHistoryTotal = 0;
      if (pkLiveUser && pkLiveUser.pkConfig) {
        oppRoom = pkLiveUser.pkConfig.host1LiveId?.toString() === liveHistoryIdStr
          ? pkLiveUser.pkConfig.host2LiveId?.toString()
          : pkLiveUser.pkConfig.host1LiveId?.toString();
        const oppHostIdStr = (pkLiveUser.pkConfig.host1Id?.toString() === hostUserIdStr
          ? pkLiveUser.pkConfig.host2Id
          : pkLiveUser.pkConfig.host1Id)?.toString() || "";
        if (oppRoom) {
          try {
            const [oppViewRes, oppHistDoc] = await Promise.all([
              LiveView.find({ liveHistoryId: oppRoom }).lean(),
              LiveHistory.findById(oppRoom).select("totalUser").lean().catch(() => null),
            ]);
            oppView = oppViewRes;
            oppHistoryTotal = oppHistDoc?.totalUser || 0;
            const mergedMap = new Map(uniqueViewMap);
            oppView.forEach((v) => {
              const uid = (v?.userId || v?._id || "").toString();
              if (uid && uid !== hostUserIdStr && uid !== oppHostIdStr && !mergedMap.has(uid)) mergedMap.set(uid, v);
            });
            combinedViewers = Array.from(mergedMap.values());
            totalViewerCount = combinedViewers.length;
          } catch (_) {}
        }
      }

      const activeViewerCount = Math.max(
        totalViewerCount,
        getRoomJoinedViewerCount(liveHistoryIdStr),
        liveHistoryDoc?.totalUser || 0,
        oppHistoryTotal
      );
      const persistedTotal = activeViewerCount;

      socket.emit("addView", activeViewerCount);
      socket.emit("listLiveViewers", combinedViewers);
      io.in(liveHistoryIdStr).emit("addView", activeViewerCount);
      io.in(liveHistoryIdStr).emit("listLiveViewers", combinedViewers);

      // If in PK mode, bridge viewer update to opponent's room as well
      if (oppRoom) {
        io.in(oppRoom).emit("listLiveViewers", combinedViewers);
        io.in(oppRoom).emit("addView", activeViewerCount);
      }

      const targetHostUserIds = [
        hostUserIdStr || null,
        pkLiveUser?.pkConfig?.host1Id,
        pkLiveUser?.pkConfig?.host2Id,
      ].filter(Boolean);

      [...new Set(targetHostUserIds.map((h) => h.toString()))].forEach((hId) => {
        io.in("globalRoom:" + hId).emit("addView", activeViewerCount);
        io.in("globalRoom:" + hId).emit("listLiveViewers", combinedViewers);
      });

      io.emit("liveUserViewUpdate", {
        liveHistoryId: liveHistoryIdStr,
        userId: hostUserIdStr,
        host2Id: pkLiveUser?.pkConfig?.host2Id?.toString() || "",
        view: activeViewerCount,
      });

      const updatePromises = [
        LiveHistory.updateOne(
          { _id: dataOfaddView.liveHistoryId },
          {
            $max: { totalUser: persistedTotal },
          },
        ),
      ];
      if (liveUser?._id) {
        updatePromises.push(
          LiveUser.updateOne(
            { _id: liveUser._id },
            {
              $set: { view: activeViewerCount },
            },
          ),
        );
      }
      if (oppRoom) {
        updatePromises.push(
          LiveUser.updateOne(
            { liveHistoryId: oppRoom },
            { $max: { view: persistedTotal } },
          ).catch(() => null),
          LiveHistory.updateOne(
            { _id: oppRoom },
            { $max: { totalUser: persistedTotal } },
          ).catch(() => null),
        );
      }
      await Promise.all(updatePromises);
      if (liveRoomMuteState.has(liveHistoryIdStr)) {
        socket.emit("roomMuteState", Object.fromEntries(liveRoomMuteState.get(liveHistoryIdStr).entries()));
      }

      const roomSockets = await io.in(liveHistoryIdStr).fetchSockets();
      console.log("liveHistoryId sockets in addView:  ", roomSockets?.length, "viewers:", totalViewerCount);
    } catch (err) {
      console.error("Error in addView:", err);
    }
  });

  socket.on("lessView", async (data) => {
    try {
      console.log("data in lessView:  ", data);

      const dataOflessView = typeof data === "string" ? JSON.parse(data) : data;
      console.log("parsed data in lessView:  ", dataOflessView);
      if (!dataOflessView?.liveHistoryId) return;

      const liveHistoryIdStr = dataOflessView.liveHistoryId.toString();

      const [sockets, liveUser, liveHistoryDoc, existLiveView] = await Promise.all([
        io.in(globalRoom).fetchSockets(),
        LiveUser.findOne({ liveHistoryId: dataOflessView.liveHistoryId }),
        LiveHistory.findById(dataOflessView.liveHistoryId).select("userId").lean(),
        dataOflessView.userId
          ? LiveView.findOne({
              userId: dataOflessView.userId,
              liveHistoryId: dataOflessView.liveHistoryId,
            })
          : Promise.resolve(null),
      ]);

      socket.leave(liveHistoryIdStr);
      if (sockets?.length) {
        sockets[0].leave(liveHistoryIdStr);
      }

      const roomSockets = await io.in(liveHistoryIdStr).fetchSockets();
      console.log("liveHistoryId sockets in lessView:  ", roomSockets?.length);

      if (dataOflessView.userId) {
        await LiveView.deleteMany({
          userId: dataOflessView.userId,
          liveHistoryId: dataOflessView.liveHistoryId,
        });
        console.log("LiveView rows deleted in lessView for user & liveHistoryId");
      } else if (existLiveView) {
        await existLiveView.deleteOne();
      }

      // Also remove leaving user from co-host / audio stage participants and notify room
      if (dataOflessView.userId && liveCoHostParticipants.has(liveHistoryIdStr)) {
        const roomParticipants = liveCoHostParticipants.get(liveHistoryIdStr);
        const uidStr = dataOflessView.userId.toString();
        if (roomParticipants.has(uidStr)) {
          roomParticipants.delete(uidStr);
          const participantList = Array.from(roomParticipants.values());
          io.in(liveHistoryIdStr).emit("participantsUpdated", participantList);
          const hostIdForParticipants = (liveUser?.userId || liveHistoryDoc?.userId || "").toString();
          if (hostIdForParticipants) {
            io.in("globalRoom:" + hostIdForParticipants).emit("participantsUpdated", participantList);
          }
        }
      }

      const hostUidInLess = (liveUser?.userId || liveHistoryDoc?.userId || "").toString();
      const rawLiveView = await LiveView.find({ liveHistoryId: dataOflessView.liveHistoryId }).lean();
      const lessUniqueMap = new Map();
      rawLiveView.forEach((v) => {
        const uid = (v?.userId || v?._id || "").toString();
        if (uid && uid !== hostUidInLess && !lessUniqueMap.has(uid)) lessUniqueMap.set(uid, v);
      });
      let combinedViewers = Array.from(lessUniqueMap.values());
      let totalCount = combinedViewers.length;
      let oppRoom = null;
      let oppHistoryTotalLess = 0;

      if (liveUser?.isPkMode && liveUser?.pkConfig) {
        oppRoom = liveUser.pkConfig.host1LiveId?.toString() === liveHistoryIdStr
          ? liveUser.pkConfig.host2LiveId?.toString()
          : liveUser.pkConfig.host1LiveId?.toString();
        const oppHostUidInLess = (liveUser.pkConfig.host1Id?.toString() === hostUidInLess
          ? liveUser.pkConfig.host2Id
          : liveUser.pkConfig.host1Id)?.toString() || "";
        if (oppRoom) {
          const [oppView, oppHistDoc] = await Promise.all([
            LiveView.find({ liveHistoryId: oppRoom }).lean(),
            LiveHistory.findById(oppRoom).select("totalUser").lean().catch(() => null),
          ]);
          oppHistoryTotalLess = oppHistDoc?.totalUser || 0;
          const mergedMap = new Map(lessUniqueMap);
          oppView.forEach((v) => {
            const uid = (v?.userId || v?._id || "").toString();
            if (uid && uid !== hostUidInLess && uid !== oppHostUidInLess && !mergedMap.has(uid)) mergedMap.set(uid, v);
          });
          combinedViewers = Array.from(mergedMap.values());
          totalCount = combinedViewers.length;
        }
      }

      const historyDocLess = await LiveHistory.findById(dataOflessView.liveHistoryId).select("totalUser").lean().catch(() => null);
      const storedLessCount = Math.max(
        totalCount,
        historyDocLess?.totalUser || 0,
        oppHistoryTotalLess,
        getRoomJoinedViewerCount(liveHistoryIdStr),
        oppRoom ? getRoomJoinedViewerCount(oppRoom) : 0
      );
      console.log("liveView in lessView (active / stored):  ", totalCount, storedLessCount);

      if (liveUser) {
        liveUser.view = Math.max(liveUser.view || 0, storedLessCount);
        await liveUser.save();
      }
      if (oppRoom) {
        io.in(oppRoom).emit("lessView", storedLessCount);
        io.in(oppRoom).emit("listLiveViewers", combinedViewers);
        await LiveUser.updateOne({ liveHistoryId: oppRoom }, { $max: { view: storedLessCount } }).catch(() => null);
      }

      io.in(liveHistoryIdStr).emit("lessView", storedLessCount);
      io.in(liveHistoryIdStr).emit("listLiveViewers", combinedViewers);

      const targetHostIds = [
        liveUser?.userId || liveHistoryDoc?.userId,
        liveUser?.pkConfig?.host1Id,
        liveUser?.pkConfig?.host2Id,
      ].filter(Boolean);
      [...new Set(targetHostIds.map((h) => h.toString()))].forEach((hId) => {
        io.in("globalRoom:" + hId).emit("lessView", storedLessCount);
        io.in("globalRoom:" + hId).emit("listLiveViewers", combinedViewers);
      });
      io.emit("liveUserViewUpdate", {
        liveHistoryId: liveHistoryIdStr,
        userId: (liveUser?.userId || liveHistoryDoc?.userId || "").toString(),
        host2Id: liveUser?.pkConfig?.host2Id?.toString() || "",
        view: storedLessCount,
      });
    } catch (err) {
      console.error("Error in lessView:", err);
    }
  });

  // getLiveViewers: host or guest can request the current list of viewers
  socket.on("getLiveViewers", async (data) => {
    try {
      const { liveHistoryId } = typeof data === "string" ? JSON.parse(data) : data;
      if (!liveHistoryId) return;
      const roomStr = liveHistoryId.toString();
      socket.join(roomStr);
      const [initialViewers, hostLiveDoc, pkLiveUser] = await Promise.all([
        LiveView.find({ liveHistoryId: roomStr }).lean(),
        LiveUser.findOne({ liveHistoryId: roomStr }).select("userId").lean().catch(() => null),
        LiveUser.findOne({
          isPkMode: true,
          $or: [
            { liveHistoryId: roomStr },
            { "pkConfig.host1LiveId": roomStr },
            { "pkConfig.host2LiveId": roomStr },
          ],
        }).select("userId pkConfig").lean(),
      ]);
      const hostUid = (hostLiveDoc?.userId || pkLiveUser?.userId || "").toString();
      const vMap = new Map();
      initialViewers.forEach((v) => {
        const uid = (v?.userId || v?._id || "").toString();
        if (uid && uid !== hostUid && !vMap.has(uid)) vMap.set(uid, v);
      });
      let viewers = Array.from(vMap.values());
      let totalCount = viewers.length;

      if (pkLiveUser && pkLiveUser.pkConfig) {
        const oppId = pkLiveUser.pkConfig.host1LiveId?.toString() === roomStr
          ? pkLiveUser.pkConfig.host2LiveId?.toString()
          : pkLiveUser.pkConfig.host1LiveId?.toString();
        const oppHostUid = (pkLiveUser.pkConfig.host1Id?.toString() === hostUid
          ? pkLiveUser.pkConfig.host2Id
          : pkLiveUser.pkConfig.host1Id)?.toString() || "";
        if (oppId) {
          try {
            const oppViewers = await LiveView.find({ liveHistoryId: oppId }).lean();
            const mergedMap = new Map(vMap);
            oppViewers.forEach((v) => {
              const uid = (v?.userId || v?._id || "").toString();
              if (uid && uid !== hostUid && uid !== oppHostUid && !mergedMap.has(uid)) mergedMap.set(uid, v);
            });
            viewers = Array.from(mergedMap.values());
            totalCount = viewers.length;
          } catch (_) {}
        }
      }

      socket.emit("listLiveViewers", viewers);
      const historyDocGet = await LiveHistory.findById(roomStr).select("totalUser").lean().catch(() => null);
      const storedGetCount = Math.max(totalCount, historyDocGet?.totalUser || 0, getRoomJoinedViewerCount(roomStr));
      socket.emit("addView", storedGetCount);
      console.log(`[getLiveViewers] Sent ${viewers.length} active viewers (storedCount: ${storedGetCount}) to socket ${socket.id}`);
    } catch (err) {
      console.error("[getLiveViewers] error:", err);
    }
  });

  socket.on("liveChat", async (data) => {
    try {
      const dataOfComment = typeof data === "string" ? JSON.parse(data) : data;
      console.log("parsed data in liveChat: ", dataOfComment);

      if (dataOfComment?.liveHistoryId) {
        socket.join(dataOfComment.liveHistoryId);
      }

      // 1. Emit liveChat to current live room
      io.in(dataOfComment?.liveHistoryId).emit("liveChat", data);

      // 2. If in PK mode, bridge liveChat to opponent's room as well
      const liveUser = await LiveUser.findOne({
        $or: [
          { liveHistoryId: dataOfComment?.liveHistoryId },
          { "pkConfig.host1LiveId": dataOfComment?.liveHistoryId },
          { "pkConfig.host2LiveId": dataOfComment?.liveHistoryId },
        ],
      }).select("isPkMode pkConfig").lean();

      if (liveUser && liveUser.isPkMode && liveUser.pkConfig) {
        const host1Room = liveUser.pkConfig.host1LiveId?.toString();
        const host2Room = liveUser.pkConfig.host2LiveId?.toString();
        const currentRoom = dataOfComment?.liveHistoryId?.toString();

        if (host1Room && host1Room !== currentRoom) {
          io.in(host1Room).emit("liveChat", data);
        }
        if (host2Room && host2Room !== currentRoom) {
          io.in(host2Room).emit("liveChat", data);
        }
      }

      if (dataOfComment?.liveHistoryId) {
        const liveHistory = await LiveHistory.findById(dataOfComment.liveHistoryId);
        if (liveHistory) {
          liveHistory.totalLiveChat += 1;
          await liveHistory.save();
        }
      }
    } catch (err) {
      console.error("Error in liveChat socket event:", err);
    }
  });

  socket.on("gift", async (data) => {
    const giftData = JSON.parse(data);
    console.log("data in gift ===================", giftData);

    try {
      const uniqueId = generateHistoryUniqueId();

      const [senderUser, receiverUser] = await Promise.all([User.findById(giftData.senderUserId), User.findById(giftData.receiverUserId)]);

      if (!senderUser) {
        console.log("Sender user not found");
        io.in("globalRoom:" + giftData.senderUserId).emit("gift", "Sender user not found");
        return;
      }

      if (!receiverUser) {
        console.log("Receiver user not found");
        io.in("globalRoom:" + giftData.receiverUserId).emit("gift", "Receiver user not found");
        return;
      }

      //const totalCoin = giftData.giftCount * giftData.coin;
      const coin = Math.abs(giftData.coin);

      if (senderUser.coin < coin) {
        console.log("senderUser does not have sufficient coin ");
        io.in("globalRoom:" + giftData.senderUserId).emit("gift", "you don't have sufficient coin");
        return;
      }

      const [updatedSenderUser, updatedReceiverUser] = await Promise.all([
        User.findOneAndUpdate({ _id: senderUser._id }, { $inc: { coin: -coin } }, { new: true }),
        User.findOneAndUpdate(
          { _id: receiverUser._id },
          {
            $inc: {
              coin: coin,
              receivedCoin: coin,
              receivedGift: 1,
            },
          },
          { new: true },
        ),
      ]);

      const sockets = await io.in(globalRoom).fetchSockets();
      sockets?.length ? sockets[0].join(giftData.liveHistoryId) : console.log("sockets not able to emit gift");

      const eventData = {
        giftData: giftData,
        senderUser: updatedSenderUser,
        receiverUser: updatedReceiverUser,
      };

      io.in(giftData.liveHistoryId).emit("gift", eventData);

      await Promise.all([
        History.create({
          userId: senderUser._id,
          otherUserId: receiverUser._id, // Assuming you want this to always be receiverUser._id (liveUser always be receiver)
          coin: coin,
          uniqueId: uniqueId,
          type: 1,
          giftId: giftData.giftId,
          videoId: null,
          date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
        }),
        LiveHistory.updateOne(
          { _id: giftData.liveHistoryId },
          {
            $inc: {
              totalGift: 1,
              totalCoinsEarned: coin,
            },
          },
        ),
      ]);

      const giftRoomSockets = await io.in(giftData.liveHistoryId).fetchSockets();
      console.log("liveHistoryId socket in gift:  ", giftRoomSockets.length);
    } catch (error) {
      console.error("Error in normalUserGift:", error);
    }
  });

  socket.on("followCountUpdated", async (data) => {
    try {
      const { liveHistoryId, incrementBy = 1 } = JSON.parse(data);
      console.log("[followCountUpdated] Data received:", { liveHistoryId, incrementBy });

      const [liveHistory] = await Promise.all([LiveHistory.findById(liveHistoryId).select("_id").lean()]);

      if (!liveHistory) {
        console.log("[followCountUpdated] No LiveStreamerHistory found for ID:", liveHistoryId);
        return;
      }

      if (!socket.rooms.has(liveHistoryId)) {
        socket.join(liveHistoryId);
        console.log(`[followCountUpdated] Joined room: ${liveHistoryId}`);
      } else {
        console.log(`[followCountUpdated] Already in room: ${liveHistoryId}`);
      }

      await LiveHistory.updateOne({ _id: liveHistory._id }, { $inc: { liveFollowCount: incrementBy } });
    } catch (error) {
      console.error("[followCountUpdated] Error:", error);
    }
  });

  //pk
  socket.on("initiatePkRequest", async (data) => {
    const parseData = JSON.parse(data);
    console.log("data in initiatePkRequest ..................................", parseData);

    try {
      if (parseData.InstantCutRequestByHost) {
        console.log("Instant Cut Request By Host", parseData?.InstantCutRequestByHost);

        io.in("globalRoom:" + parseData?.host2Id).emit("pkInviteIncoming", data);
      } else {
        console.log("Request accept by Host");

        io.in("globalRoom:" + parseData?.host2Id.toString()).emit("pkInviteIncoming", data);
      }
    } catch (error) {
      console.error("Error creating PK request:", error);
    }
  });

  socket.on("pkRequestResponse", async (data) => {
    const parseData = JSON.parse(data);
    console.log("data in pkRequestResponse ..................................", parseData);

    const [user1, user2] = await Promise.all([User.findById(parseData.HOST_1_ID), User.findById(parseData.HOST_2_ID)]);

    if (!user1) {
      io.in("globalRoom:" + parseData.host1Id).emit("pkAnswer", "Host 1 is Not Found");
    }

    if (!user2) {
      io.in("globalRoom:" + parseData.host2Id).emit("pkAnswer", "Host 2 is Not Found");
    }

    if (parseData.isAccept) {
      console.log("Pk isAccept: ", parseData.isAccept);

      const pkId = Math.floor(Math.random() * 10000000) + 99999999;

      let pkTime = settingJSON.pkEndTime ? Number(settingJSON.pkEndTime) : 120;
      const endTime = new Date(Date.now() + pkTime * 1000);
      const endTimeIso = endTime.toISOString();

      var duration = Math.max(0, Math.round((endTime.getTime() - Date.now()) / 1000));

      const [liveUser1, liveUser2] = await Promise.all([
        LiveUser.findOneAndUpdate(
          {
            userId: parseData?.HOST_1_ID,
          },
          {
            $set: {
              isPkMode: true,
              pkEndTime: endTimeIso,
              pkId: pkId,
              "pkConfig.host1Id": parseData?.HOST_1_ID,
              "pkConfig.host2Id": parseData?.HOST_2_ID,
              "pkConfig.host1Image": parseData?.HOST_1_IMAGE,
              "pkConfig.host2Image": parseData?.HOST_2_IMAGE,
              "pkConfig.host1Name": parseData?.HOST_1_NAME,
              "pkConfig.host2Name": parseData?.HOST_2_NAME,
              "pkConfig.host1UniqueId": parseData?.HOST_1_UNIQUEID,
              "pkConfig.host2UniqueId": parseData?.HOST_2_UNIQUEID,
              "pkConfig.host1Channel": parseData?.HOST_1_CHANNEL,
              "pkConfig.host2Channel": parseData?.HOST_2_CHANNEL,
              "pkConfig.host1LiveId": parseData?.HOST_1_LIVEID,
              "pkConfig.host2LiveId": parseData?.HOST_2_LIVEID,
              "pkConfig.host2ObjId": parseData?.HOST_2_LIVE_OBJ_ID,

              "pkConfig.host1Details.userId": user1?._id,
              "pkConfig.host1Details.name": user1?.name,
              "pkConfig.host1Details.userName": user1?.userName,
              "pkConfig.host1Details.coin": user1?.coin,
              "pkConfig.host1Details.image": user1?.image,
              "pkConfig.host1Details.countryFlagImage": user1?.countryFlagImage,
              "pkConfig.host1Details.country": user1?.country,
              "pkConfig.host1Details.uniqueId": user1?.uniqueId,
              "pkConfig.host1Details.isProfileImageBanned": user1?.isProfileImageBanned,

              "pkConfig.host2Details.userId": user2?._id,
              "pkConfig.host2Details.name": user2?.name,
              "pkConfig.host2Details.coin": user2?.coin,
              "pkConfig.host2Details.image": user2?.image,
              "pkConfig.host2Details.countryFlagImage": user2?.countryFlagImage,
              "pkConfig.host2Details.country": user2?.country,
              "pkConfig.host2Details.uniqueId": user2?.uniqueId,
              "pkConfig.host2Details.isProfileImageBanned": user2?.isProfileImageBanned,
            },
          },
          { new: true },
        ),
        LiveUser.findOneAndUpdate(
          {
            userId: parseData?.HOST_2_ID,
          },
          {
            $set: {
              isPkMode: true,
              pkEndTime: endTimeIso,
              pkId: pkId,
              "pkConfig.host1Id": parseData?.HOST_2_ID,
              "pkConfig.host2Id": parseData?.HOST_1_ID,
              "pkConfig.host1Image": parseData?.HOST_2_IMAGE,
              "pkConfig.host2Image": parseData?.HOST_1_IMAGE,
              "pkConfig.host1Name": parseData?.HOST_2_NAME,
              "pkConfig.host2Name": parseData?.HOST_1_NAME,
              "pkConfig.host1UniqueId": parseData?.HOST_1_UNIQUEID,
              "pkConfig.host2UniqueId": parseData?.HOST_2_UNIQUEID,
              "pkConfig.host1Channel": parseData?.HOST_2_CHANNEL,
              "pkConfig.host2Channel": parseData?.HOST_1_CHANNEL,
              "pkConfig.host1LiveId": parseData?.HOST_2_LIVEID,
              "pkConfig.host2ObjId": parseData?.HOST_1_LIVE_OBJ_ID,
              "pkConfig.host2LiveId": parseData?.HOST_1_LIVEID,

              "pkConfig.host1Details.userId": user2?._id,
              "pkConfig.host1Details.name": user2?.name,
              "pkConfig.host1Details.userName": user2?.userName,
              "pkConfig.host1Details.coin": user2?.coin,
              "pkConfig.host1Details.image": user2?.image,
              "pkConfig.host1Details.countryFlagImage": user2?.countryFlagImage,
              "pkConfig.host1Details.country": user2?.country,
              "pkConfig.host1Details.uniqueId": user2?.uniqueId,
              "pkConfig.host1Details.isProfileImageBanned": user2?.isProfileImageBanned,

              "pkConfig.host2Details.userId": user1?._id,
              "pkConfig.host2Details.name": user1?.name,
              "pkConfig.host2Details.coin": user1?.coin,
              "pkConfig.host2Details.image": user1?.image,
              "pkConfig.host2Details.countryFlagImage": user1?.countryFlagImage,
              "pkConfig.host2Details.country": user1?.country,
              "pkConfig.host2Details.uniqueId": user1?.uniqueId,
              "pkConfig.host2Details.isProfileImageBanned": user1?.isProfileImageBanned,
            },
          },
          { new: true },
        ),
      ]);

      const [responseForUser1, responseForUser2] = await Promise.all([
        LiveUser.aggregate([
          {
            $match: { _id: { $eq: liveUser2?._id } },
          },
          { $addFields: { duration: duration } },
          {
            $project: {
              _id: 1,
              userId: 1,
              name: 1,
              userName: 1,
              image: 1,
              token: 1,
              channel: 1,
              coin: 1,
              duration: 1,
              isPkMode: 1,
              pkEndTime: 1,
              pkId: 1,
              pkConfig: 1,
              liveHistoryId: 1,
              view: 1,
            },
          },
        ]),
        LiveUser.aggregate([
          {
            $match: { _id: { $eq: liveUser1?._id } },
          },
          { $addFields: { duration: duration } },
          {
            $project: {
              _id: 1,
              userId: 1,
              name: 1,
              userName: 1,
              image: 1,
              token: 1,
              channel: 1,
              coin: 1,
              duration: 1,
              isPkMode: 1,
              pkEndTime: 1,
              pkId: 1,
              pkConfig: 1,
              liveHistoryId: 1,
              view: 1,
            },
          },
        ]),
      ]);

      const event1Data = {
        data: data,
        response: responseForUser2[0],
      };

      const event2Data = {
        data: data,
        response: responseForUser1[0],
      };

      io.in(parseData?.HOST_1_LIVEID).emit("pkRequestResponse", event1Data);
      io.in(parseData?.HOST_2_LIVEID).emit("pkRequestResponse", event2Data);
      io.emit("liveUserStarted", {
        userId: parseData?.HOST_1_ID?.toString() || "",
        liveHistoryId: parseData?.HOST_1_LIVEID?.toString() || "",
        isPkMode: true,
      });

      try {
        const [viewers1, viewers2, hist1, hist2] = await Promise.all([
          LiveView.find({ liveHistoryId: parseData?.HOST_1_LIVEID }).lean(),
          LiveView.find({ liveHistoryId: parseData?.HOST_2_LIVEID }).lean(),
          LiveHistory.findById(parseData?.HOST_1_LIVEID).select("totalUser").lean().catch(() => null),
          LiveHistory.findById(parseData?.HOST_2_LIVEID).select("totalUser").lean().catch(() => null),
        ]);
        const mergedMap = new Map();
        [...(viewers1 || []), ...(viewers2 || [])].forEach((v) => {
          const uid = (v?.userId || v?._id || "").toString();
          if (uid && !mergedMap.has(uid)) mergedMap.set(uid, v);
        });
        const mergedViewers = Array.from(mergedMap.values());
        const totalPkViewers = Math.max(mergedViewers.length, hist1?.totalUser || 0, hist2?.totalUser || 0);
        await Promise.all([
          LiveUser.updateOne({ liveHistoryId: parseData?.HOST_1_LIVEID }, { $set: { view: totalPkViewers } }).catch(() => null),
          LiveUser.updateOne({ liveHistoryId: parseData?.HOST_2_LIVEID }, { $set: { view: totalPkViewers } }).catch(() => null),
        ]);
        io.in(parseData?.HOST_1_LIVEID).emit("addView", totalPkViewers);
        io.in(parseData?.HOST_2_LIVEID).emit("addView", totalPkViewers);
        io.in("globalRoom:" + parseData?.HOST_1_ID).emit("addView", totalPkViewers);
        io.in("globalRoom:" + parseData?.HOST_2_ID).emit("addView", totalPkViewers);
        io.in(parseData?.HOST_1_LIVEID).emit("listLiveViewers", mergedViewers);
        io.in(parseData?.HOST_2_LIVEID).emit("listLiveViewers", mergedViewers);
      } catch (_) {}

      // Send PK Match push notification strictly to followers of host1 and host2
      (async () => {
        try {
          const host1Id = parseData?.HOST_1_ID;
          const host2Id = parseData?.HOST_2_ID;
          if (!host1Id || !host2Id) return;

          const host1Name = user1?.name || parseData?.HOST_1_NAME || "Host 1";
          const host2Name = user2?.name || parseData?.HOST_2_NAME || "Host 2";

          const [followers1, followers2] = await Promise.all([
            FollowerFollowing.find({ toUserId: host1Id }).distinct("fromUserId"),
            FollowerFollowing.find({ toUserId: host2Id }).distinct("fromUserId"),
          ]);

          const followerSet = new Set([
            ...(followers1 || []).map((id) => id.toString()),
            ...(followers2 || []).map((id) => id.toString()),
          ]);
          followerSet.delete(host1Id.toString());
          followerSet.delete(host2Id.toString());

          const targetFollowerIds = Array.from(followerSet);
          if (targetFollowerIds.length > 0) {
            const nowStr = moment().tz("Asia/Kolkata").format("DD/MM/YYYY, hh:mm:ss A");

            // In-app notifications
            const inAppList = targetFollowerIds.map((fId) => {
              const follows1 = (followers1 || []).map((x) => x.toString()).includes(fId);
              const myHost = follows1 ? host1Name : host2Name;
              const oppHost = follows1 ? host2Name : host1Name;
              const hostImg = follows1 ? (user1?.image || "") : (user2?.image || "");
              return {
                userId: fId,
                otherUserId: follows1 ? host1Id : host2Id,
                title: `🔥 PK Battle: ${myHost} vs ${oppHost}! ⚔️`,
                message: `🥊 Live PK match just started! Tap to join and support ${myHost}! 🏆`,
                image: hostImg,
                date: nowStr,
              };
            });
            Notification.insertMany(inAppList).catch((e) => console.warn("PK in-app notification error:", e.message));

            // Push notifications via FCM
            const targetUsers = await User.find({
              _id: { $in: targetFollowerIds },
              isBlock: false,
            }).select("fcmToken _id").lean();

            const rawTokens = targetUsers.map((u) => u.fcmToken).filter(Boolean);
            const hostTokens = [user1?.fcmToken, user2?.fcmToken].filter(Boolean);
            const tokens = [...new Set(rawTokens.filter(
              (t) => typeof t === "string" && t.trim().length > 20 && !t.startsWith("dummy") && !t.startsWith("connect_default") && !t.startsWith("token_") && !hostTokens.includes(t.trim())
            ))];

            console.log(`[PK Notification] Sending to ${tokens.length} followers for PK battle between ${host1Name} and ${host2Name}`);

            if (tokens.length > 0) {
              const adminInstance = await admin;
              for (let i = 0; i < tokens.length; i += 500) {
                const batch = tokens.slice(i, i + 500);
                const payload = {
                  tokens: batch,
                  notification: {
                    title: `🔥 PK Battle: ${host1Name} VS ${host2Name}! ⚔️`,
                    body: `🥊 Live PK match just started! Tap to join and support your streamer! 🏆`,
                    image: user1?.image || undefined,
                  },
                  data: {
                    type: "PK",
                    userId: host1Id.toString(),
                    liveHistoryId: parseData?.HOST_1_LIVEID?.toString() || "",
                    liveUserObjId: parseData?.HOST_1_LIVE_OBJ_ID?.toString() || "",
                    name: host1Name,
                    image: user1?.image || "",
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
                  .then((res) => {
                    console.log(`[PK Notification] Result: ${res.successCount} success, ${res.failureCount} failed`);
                  })
                  .catch((err) => {
                    console.error("Error sending PK multicast notification:", err);
                  });
              }
            }
          }
        } catch (pkErr) {
          console.warn("PK notification setup error:", pkErr.message);
        }
      })();

      // const pkHostsInfo = await LiveUser.find({
      //   isPkMode: true,
      //   liveHistoryId: parseData?.HOST_1_LIVEID,
      // })
      //   .select("pkConfig.host1Id pkConfig.host2Id pkConfig.host1Name pkConfig.host1Image pkConfig.host2Name pkConfig.host2Image")
      //   .lean();

      // if (pkHostsInfo) {
      //   io.in(parseData?.HOST_1_LIVEID).emit("pkHostsInfo", pkHostsInfo[0]?.pkConfig);
      //   io.in(parseData?.HOST_2_LIVEID).emit("pkHostsInfo", pkHostsInfo[0]?.pkConfig);
      // }
    } else {
      console.log("Pk isAccept: ", parseData.isAccept);

      const host1LiveId = await LiveHistory.findById(parseData.HOST_1_LIVEID);
      if (host1LiveId) {
        const event1Data = {
          data: data,
          response: {},
        };

        io.in(parseData.HOST_1_LIVEID).emit("pkRequestResponse", event1Data);
        io.in(parseData.HOST_2_LIVEID).emit("pkRequestResponse", event1Data);
      }
    }
  });

  socket.on("submitPkBattleGift", async (data) => {
    const giftData = JSON.parse(data);
    console.log("Received submitPkBattleGift data:", giftData);

    const [gift, senderUser] = await Promise.all([Gift.findById(giftData.giftId), User.findById(giftData.senderUserId)]);

    if (!gift) {
      console.log("Gift not found");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "Gift not found!");
      return;
    }

    if (!senderUser) {
      console.log("Sender user not found");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "Sender user not found!");
      return;
    }

    const receiverUsers = Array.isArray(giftData?.receiverUserId) ? giftData.receiverUserId.map((id) => id.trim()) : [];
    if (receiverUsers.length === 0) {
      console.log("No receiver users provided");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "No receiver user provided!");
      return;
    }

    const missingReceivers = [];
    for (const receiverId of receiverUsers) {
      const receiverUser = await User.findById(receiverId).select("_id").lean();
      if (!receiverUser) {
        missingReceivers.push(receiverId);
      }
    }

    if (missingReceivers.length > 0) {
      const message = `Receiver user(s) not found: ${missingReceivers.join(", ")}`;
      console.log(message);
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", message);
      return;
    }

    const coin = Math.abs(gift.coin);
    const totalCoinCost = coin * receiverUsers.length;

    if (senderUser.coin < totalCoinCost) {
      console.log("Sender user doesn't have enough coins");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "You don't have sufficient coins!");
      return;
    }

    const receiverPkLiveUser = await LiveUser.findOne({
      userId: receiverUsers[0],
      isPkMode: true,
    });

    if (!receiverPkLiveUser || !receiverPkLiveUser.isPkMode) {
      console.log("PK Mode not active for receiver");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "Something went wrong, PK not active!");
      return;
    }

    const targetUserIdStr = (receiverUsers[0] || "").toString().trim();
    const hostAId = receiverPkLiveUser.pkConfig?.host1Id?.toString();
    const hostBId = receiverPkLiveUser.pkConfig?.host2Id?.toString();

    const [liveUserA, liveUserB] = await Promise.all([
      LiveUser.findOne({ userId: hostAId, isPkMode: true }),
      LiveUser.findOne({ userId: hostBId, isPkMode: true }),
    ]);

    if (!liveUserA || !liveUserB) {
      console.log("Hosts not found for PK");
      io.in("globalRoom:" + giftData.senderUserId).emit("submitPkBattleGift", "Something went wrong, Hosts not found for PK!");
      return;
    }

    const liveUser1 = liveUserA;
    const liveUser2 = liveUserB;

    // Determine which host received the gift and update both hosts symmetrically
    if (targetUserIdStr === hostBId) {
      // Gift went to Host B (e.g. Emily)
      // On Host B's document: Host B is local -> increment localRank
      await liveUserB.updateOne({
        $inc: {
          "pkConfig.localRank": coin,
          "pkConfig.host1Details.coin": coin,
        },
      });
      // On Host A's document: Host B is remote -> increment remoteRank
      await liveUserA.updateOne({
        $inc: {
          "pkConfig.remoteRank": coin,
          "pkConfig.host2Details.coin": coin,
        },
      });
    } else {
      // Gift went to Host A (e.g. Allen) or default
      // On Host A's document: Host A is local -> increment localRank
      await liveUserA.updateOne({
        $inc: {
          "pkConfig.localRank": coin,
          "pkConfig.host1Details.coin": coin,
        },
      });
      // On Host B's document: Host A is remote -> increment remoteRank
      await liveUserB.updateOne({
        $inc: {
          "pkConfig.remoteRank": coin,
          "pkConfig.host2Details.coin": coin,
        },
      });
    }

    for (let receiverUserId of receiverUsers) {
      receiverUserId = receiverUserId.trim();

      const [uniqueId, receiverUser, receiverLiveUser] = await Promise.all([
        generateHistoryUniqueId(),
        User.findById(receiverUserId).select("_id").lean(),
        LiveUser.findOne({
          userId: receiverUserId,
          isPkMode: true,
        }),
      ]);

      if (!receiverUser) {
        console.log("Receiver user not found:", receiverUserId);
        continue;
      }

      if (!receiverLiveUser) {
        console.log("Receiver LiveUser not found for:", receiverUserId);
        continue;
      }

      const topGifter = await TopGifter.findOneAndUpdate(
        { liveHistoryId: receiverLiveUser.liveHistoryId, "gifters.userId": senderUser._id },
        { $inc: { "gifters.$.totalCoins": coin } },
        { new: true },
      );

      if (!topGifter) {
        await TopGifter.findOneAndUpdate(
          { liveHistoryId: receiverLiveUser.liveHistoryId },
          {
            $push: {
              gifters: { userId: senderUser._id, totalCoins: coin },
            },
          },
          { upsert: true, new: true },
        );
      }

      const updatedTopGifterData = await TopGifter.findOne({ liveHistoryId: receiverLiveUser.liveHistoryId }).select("gifters").populate("gifters.userId", "name image isProfilePicBanned").lean();
      const sortedTopGifters = updatedTopGifterData?.gifters?.sort((a, b) => b.totalCoins - a.totalCoins)?.slice(0, 5) || [];

      const topGifterEvent = {
        liveHistoryId: receiverLiveUser.liveHistoryId.toString(),
        topGifters: sortedTopGifters,
      };

      if (liveUser1?.pkConfig?.host1LiveId) {
        io.in(liveUser1.pkConfig.host1LiveId).emit("updateTopGiftContributors", topGifterEvent);
      }

      if (liveUser2?.pkConfig?.host1LiveId) {
        io.in(liveUser2.pkConfig.host1LiveId).emit("updateTopGiftContributors", topGifterEvent);
      }

      await Promise.all([
        User.updateOne(
          { _id: receiverUser._id },
          {
            $inc: {
              coin: coin,
              receivedCoin: coin,
              receivedGift: 1,
            },
          },
        ),
        History.create({
          userId: senderUser._id,
          otherUserId: receiverUser._id,
          coin: coin,
          uniqueId: uniqueId,
          type: 1,
          giftId: giftData.giftId,
          videoId: null,
          date: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }),
        }),
      ]);
    }

    var duration = Math.round((new Date(liveUser1?.pkEndTime).getTime() - new Date().getTime()) / 1000);
    if (duration < 0) duration = 0;

    const [host1Response, host2Response] = await Promise.all([
      LiveUser.aggregate([
        { $match: { _id: liveUser1._id } },
        { $addFields: { duration } },
        {
          $project: {
            userId: 1,
            name: 1,
            userName: 1,
            image: 1,
            token: 1,
            channel: 1,
            coin: 1,
            duration: 1,
            isPkMode: 1,
            pkEndTime: 1,
            pkId: 1,
            pkConfig: 1,
            liveHistoryId: 1,
            view: 1,
          },
        },
      ]),
      LiveUser.aggregate([
        { $match: { _id: liveUser2._id } },
        { $addFields: { duration } },
        {
          $project: {
            userId: 1,
            name: 1,
            userName: 1,
            image: 1,
            token: 1,
            channel: 1,
            coin: 1,
            duration: 1,
            isPkMode: 1,
            pkEndTime: 1,
            pkId: 1,
            pkConfig: 1,
            liveHistoryId: 1,
            view: 1,
          },
        },
      ]),
    ]);

    if (liveUser1?.pkConfig?.host1LiveId) {
      io.in(liveUser1.pkConfig.host1LiveId).emit("submitPkBattleGift", {
        giftData,
        response: host1Response[0],
      });
    }

    if (liveUser2?.pkConfig?.host1LiveId) {
      io.in(liveUser2.pkConfig.host1LiveId).emit("submitPkBattleGift", {
        giftData,
        response: host2Response[0],
      });
    }

    await Promise.all([
      User.updateOne({ _id: senderUser._id }, { $inc: { coin: -totalCoinCost } }),
      LiveHistory.updateOne(
        { _id: giftData.liveHistoryId },
        {
          $inc: {
            totalGift: 1,
            totalCoinsEarned: totalCoinCost,
          },
        },
      ),
    ]);
  });

  socket.on("terminatePkBattle", async (data) => {
    const parsedData = JSON.parse(data);
    console.log("parsedData in terminatePkBattle: ", parsedData);

    try {
      const lookupUserId = (parsedData?.userId || parsedData?.pkEndUserId || "").toString();
      const lookupHistoryId = (parsedData?.liveHistoryId || "").toString();

      let [user, liveUser, liveHistory] = await Promise.all([
        User.findOne({
          _id: lookupUserId,
          ...(lookupHistoryId ? { liveHistoryId: lookupHistoryId } : {}),
        }),
        LiveUser.findOne({
          isPkMode: true,
          ...(lookupUserId ? { userId: lookupUserId } : {}),
          ...(lookupHistoryId ? { liveHistoryId: lookupHistoryId } : {}),
        }),
        lookupHistoryId ? LiveHistory.findById(lookupHistoryId) : Promise.resolve(null),
      ]);

      if (!liveUser) {
        liveUser = await LiveUser.findOne({
          isPkMode: true,
          $or: [
            { "pkConfig.host1Id": lookupUserId },
            { "pkConfig.host2Id": lookupUserId },
            { "pkConfig.host1LiveId": lookupHistoryId },
            { "pkConfig.host2LiveId": lookupHistoryId },
          ],
        });
      }

      if (!user && lookupUserId) {
        user = await User.findById(lookupUserId);
      }

      if (!user) {
        console.error("User not found.");
        return;
      }

      if (!liveUser) {
        console.warn(`No LiveUser found with userId: ${parsedData?.userId} and liveHistoryId: ${parsedData?.liveHistoryId}`);
        return;
      }

      if (user) {
        if (liveUser && liveUser.isPkMode) {
          console.log("When PK started and it's end: ", liveUser.isPkMode);

          const abc = io.sockets.adapter.rooms.get(liveUser.pkConfig.host1LiveId);
          console.log("ROOM host1LiveId ======", liveUser.pkConfig.host1LiveId, abc);

          const xyz = io.sockets.adapter.rooms.get(liveUser.pkConfig.host2LiveId);
          console.log("ROOM host2LiveId ======", liveUser.pkConfig.host2LiveId, xyz);

          var duration = Math.round((new Date(liveUser.pkEndTime).getTime() - new Date().getTime()) / 1000);
          if (duration < 0) {
            duration = 0;
          }

          let winnerHost1 = 0;
          let winnerHost2 = 0;
          const isForfeit = parsedData?.isManualMode === true || parsedData?.isForfeit === true;
          const forfeitingUserId = (parsedData?.pkEndUserId || parsedData?.userId || "").toString();
          const host1IdStr = (liveUser.pkConfig?.host1Id || "").toString();
          const host2IdStr = (liveUser.pkConfig?.host2Id || "").toString();
          const combinedRank = (liveUser.pkConfig?.localRank || 0) + (liveUser.pkConfig?.remoteRank || 0);
          const winnerFullPoints = combinedRank > 0 ? combinedRank : 100;

          if (isForfeit && forfeitingUserId) {
            if (forfeitingUserId === host1IdStr) {
              // Caller exited early -> opponent (host2) wins with full points
              winnerHost1 = 1;
              winnerHost2 = 2;
              await Promise.all([
                LiveUser.findOneAndUpdate(
                  { _id: liveUser._id },
                  {
                    "pkConfig.isWinner": 1,
                    "pkConfig.localRank": 0,
                    "pkConfig.remoteRank": winnerFullPoints,
                  },
                  { new: true, lean: true },
                ),
                LiveUser.findOneAndUpdate(
                  { userId: liveUser.pkConfig.host2Id },
                  {
                    "pkConfig.isWinner": 2,
                    "pkConfig.localRank": winnerFullPoints,
                    "pkConfig.remoteRank": 0,
                  },
                  { new: true, lean: true },
                ),
              ]);
            } else {
              // Opponent exited early -> host1 wins with full points
              winnerHost1 = 2;
              winnerHost2 = 1;
              await Promise.all([
                LiveUser.findOneAndUpdate(
                  { _id: liveUser._id },
                  {
                    "pkConfig.isWinner": 2,
                    "pkConfig.localRank": winnerFullPoints,
                    "pkConfig.remoteRank": 0,
                  },
                  { new: true, lean: true },
                ),
                LiveUser.findOneAndUpdate(
                  { userId: liveUser.pkConfig.host2Id },
                  {
                    "pkConfig.isWinner": 1,
                    "pkConfig.localRank": 0,
                    "pkConfig.remoteRank": winnerFullPoints,
                  },
                  { new: true, lean: true },
                ),
              ]);
            }
          } else {
            if (liveUser.pkConfig.localRank > liveUser.pkConfig.remoteRank) {
              winnerHost1 = 2;
              winnerHost2 = 1;
            } else if (liveUser.pkConfig.localRank < liveUser.pkConfig.remoteRank) {
              winnerHost1 = 1;
              winnerHost2 = 2;
            }

            await Promise.all([
              LiveUser.findOneAndUpdate({ _id: liveUser._id }, { "pkConfig.isWinner": winnerHost1 }, { new: true, lean: true }),
              LiveUser.findOneAndUpdate({ userId: liveUser.pkConfig.host2Id }, { "pkConfig.isWinner": winnerHost2 }, { new: true, lean: true }),
            ]);
          }

          const [responseForUser1, responseForUser2] = await Promise.all([
            LiveUser.aggregate([
              {
                $match: {
                  userId: {
                    $eq: new mongoose.Types.ObjectId(liveUser.pkConfig.host2Id),
                  },
                },
              },
              { $addFields: { duration: duration } },
              {
                $project: {
                  _id: 1,
                  userId: 1,
                  name: 1,
                  userName: 1,
                  image: 1,
                  token: 1,
                  channel: 1,
                  coin: 1,
                  duration: 1,
                  isPkMode: 1,
                  totalPkRounds: 1,
                  pkConfig: 1,
                  liveHistoryId: 1,
                  view: 1,
                },
              },
            ]),
            LiveUser.aggregate([
              {
                $match: {
                  userId: {
                    $eq: new mongoose.Types.ObjectId(liveUser.pkConfig.host1Id),
                  },
                }, //same as liveUser._id
              },
              { $addFields: { duration: duration } },
              {
                $project: {
                  _id: 1,
                  userId: 1,
                  name: 1,
                  userName: 1,
                  image: 1,
                  token: 1,
                  channel: 1,
                  coin: 1,
                  duration: 1,
                  isPkMode: 1,
                  totalPkRounds: 1,
                  pkConfig: 1,
                  liveHistoryId: 1,
                  view: 1,
                },
              },
            ]),
          ]);

          io.in(liveUser.pkConfig.host1LiveId).emit("terminatePkBattle", {
            isManualMode: parsedData?.isManualMode,
            isForfeit: isForfeit,
            pkEndUserId: parsedData?.pkEndUserId,
            data: responseForUser2[0],
            winner: responseForUser2[0]?.pkConfig.isWinner == 2 ? responseForUser2[0]?.pkConfig.host1Details : responseForUser2[0]?.pkConfig.host2Details,
          });

          const oppPayload = {
            isManualMode: parsedData?.isManualMode,
            isForfeit: isForfeit,
            pkEndUserId: parsedData?.pkEndUserId,
            data: responseForUser1[0],
            winner: responseForUser1[0]?.pkConfig.isWinner == 2 ? responseForUser1[0]?.pkConfig.host1Details : responseForUser1[0]?.pkConfig.host2Details,
          };
          io.in(liveUser.pkConfig.host2LiveId).emit("terminatePkBattle", oppPayload);
          if (host2IdStr) {
            io.in("globalRoom:" + host2IdStr).emit("terminatePkBattle", oppPayload);
          }

          if (parsedData.isManualMode === true) {
            console.log("isManualMode listen in terminatePkBattle:   ", parsedData.isManualMode);

            const forfeitingUserDoc = forfeitingUserId ? await User.findById(forfeitingUserId) : user;
            const forfeitingHistDoc = forfeitingUserDoc?.liveHistoryId
              ? await LiveHistory.findById(forfeitingUserDoc.liveHistoryId)
              : (liveHistory?.userId?.toString() === forfeitingUserId ? liveHistory : null);

            if (forfeitingHistDoc) {
              const endTime = moment().tz("Asia/Kolkata").format();
              const start = moment.tz(forfeitingHistDoc.startTime, "Asia/Kolkata");
              const end = moment.tz(endTime, "Asia/Kolkata");
              const duration = moment.utc(end.diff(start)).format("HH:mm:ss");

              forfeitingHistDoc.endTime = endTime;
              forfeitingHistDoc.duration = duration;
              await forfeitingHistDoc.save().catch(() => null);
            }

            if (forfeitingUserDoc?.isLive) {
              console.log("forfeiting user live ended in pkEnd:", forfeitingUserId);

              await Promise.all([
                User.findOneAndUpdate(
                  { _id: forfeitingUserDoc._id },
                  {
                    $set: { isLive: false, isBusy: false, liveHistoryId: null },
                  },
                  { new: true },
                ),
                LiveUser.deleteOne({
                  isPkMode: true,
                  userId: forfeitingUserDoc._id,
                }),
                forfeitingHistDoc ? LiveView.deleteMany({ liveHistoryId: forfeitingHistDoc._id }) : Promise.resolve(),
              ]);

              io.emit("liveUserLeft", {
                userId: forfeitingUserDoc._id.toString(),
                liveHistoryId: forfeitingHistDoc?._id?.toString() || "",
              });
            }

            const forfeitingLiveId = forfeitingHistDoc?._id?.toString() || (forfeitingUserId === host1IdStr ? liveUser.pkConfig?.host1LiveId : liveUser.pkConfig?.host2LiveId);
            if (forfeitingLiveId) {
              const sockets = await io.in(forfeitingLiveId).fetchSockets();
              sockets?.length ? io.socketsLeave(forfeitingLiveId) : null;
            }
          }

          io.emit("pkMatchEnded", {
            liveHistoryId: parsedData?.liveHistoryId?.toString() || "",
            userId: user._id.toString(),
          });

          // Preserve total/peak viewer count on remaining host after PK ends
          const host1HistId = liveUser.pkConfig?.host1LiveId;
          const host2HistId = liveUser.pkConfig?.host2LiveId;
          const [h1Hist, h2Hist, h1Lu, h2Lu] = await Promise.all([
            host1HistId ? LiveHistory.findById(host1HistId).select("totalUser").lean().catch(() => null) : Promise.resolve(null),
            host2HistId ? LiveHistory.findById(host2HistId).select("totalUser").lean().catch(() => null) : Promise.resolve(null),
            LiveUser.findOne({ userId: liveUser.pkConfig?.host1Id }).select("view").lean().catch(() => null),
            LiveUser.findOne({ userId: liveUser.pkConfig?.host2Id }).select("view").lean().catch(() => null),
          ]);
          const maxPkViews = Math.max(h1Hist?.totalUser || 0, h2Hist?.totalUser || 0, h1Lu?.view || 0, h2Lu?.view || 0);

          await Promise.all([
            ...(maxPkViews > 0
              ? [
                  LiveUser.updateMany({ pkId: liveUser.pkId }, { $max: { view: maxPkViews } }).catch(() => null),
                  ...(host1HistId ? [LiveHistory.updateOne({ _id: host1HistId }, { $max: { totalUser: maxPkViews } }).catch(() => null)] : []),
                  ...(host2HistId ? [LiveHistory.updateOne({ _id: host2HistId }, { $max: { totalUser: maxPkViews } }).catch(() => null)] : []),
                ]
              : []),
            LiveUser.updateMany(
              { pkId: liveUser.pkId },
              {
                $set: {
                  isPkMode: false,
                  isPkRound: false,
                  pkId: null,
                  pkEndTime: null,
                  "pkConfig.host1Id": null,
                  "pkConfig.host2Id": null,
                  "pkConfig.host1Token": null,
                  "pkConfig.host2Token": null,
                  "pkConfig.host1Channel": null,
                  "pkConfig.host2Channel": null,

                  "pkConfig.host1UniqueId": null,
                  "pkConfig.host2UniqueId": null,
                  "pkConfig.host1Name": null,
                  "pkConfig.host2Name": null,
                  "pkConfig.host1Image": null,
                  "pkConfig.host2Image": null,
                  "pkConfig.host1LiveId": null,
                  "pkConfig.host2LiveId": null,
                  "pkConfig.host1AgoraUID": 0,
                  "pkConfig.host2AgoraUID": 0,

                  "pkConfig.localRank": 0,
                  "pkConfig.remoteRank": 0,
                  "pkConfig.isWinner": 0,

                  "pkConfig.host1Details.name": null,
                  "pkConfig.host1Details.coin": 0,
                  "pkConfig.host1Details.image": null,
                  "pkConfig.host1Details.countryFlagImage": null,
                  "pkConfig.host1Details.country": null,
                  "pkConfig.host1Details.uniqueId": null,

                  "pkConfig.host2Details.name": null,
                  "pkConfig.host2Details.coin": 0,
                  "pkConfig.host2Details.image": null,
                  "pkConfig.host2Details.countryFlagImage": null,
                  "pkConfig.host2Details.country": null,
                  "pkConfig.host2Details.uniqueId": null,
                },
              },
              { new: true },
            ),
            TopGifter.deleteMany({
              liveHistoryId: liveUser.pkConfig.host1LiveId,
            }),
            TopGifter.deleteMany({
              liveHistoryId: liveUser.pkConfig.host2LiveId,
            }),
          ]);
        } else {
          console.log("When PK is not started in terminatePkBattle event");

          io.in(parsedData?.liveHistoryId).emit("terminatePkBattle", data);
        }
      }
    } catch (error) {
      console.error("Error in pkEnd:", error);
    }
  });

  
    // =========================================================================
    // MULTI-LIVE / CO-HOST HANDLERS
    // =========================================================================

    async function getHostUserIdForLiveHistory(liveHistoryId, liveUserObjId) {
      try {
        if (liveUserObjId) {
          const liveUser = await LiveUser.findById(liveUserObjId).select("userId").lean();
          if (liveUser?.userId) return liveUser.userId.toString();
        }
        if (liveHistoryId) {
          const liveUser = await LiveUser.findOne({ liveHistoryId }).select("userId").lean();
          if (liveUser?.userId) return liveUser.userId.toString();
        }
      } catch (err) {
        console.error("Error looking up host userId:", err);
      }
      return null;
    }

    socket.on("callJoinRequest", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        console.log("SOCKET: callJoinRequest received:", parseData);

        if (!liveHistoryId || !targetUserId) {
          console.warn("SOCKET: Missing liveHistoryId or userId in callJoinRequest");
          return;
        }

        socket.join(liveHistoryId);

        if (!liveCoHostRequests.has(liveHistoryId)) {
          liveCoHostRequests.set(liveHistoryId, new Map());
        }
        const roomRequests = liveCoHostRequests.get(liveHistoryId);
        roomRequests.set(targetUserId, {
          ...parseData,
          isRequested: true,
          isAccepted: false,
        });

        const requestList = Array.from(roomRequests.values());
        const hostUserId = await getHostUserIdForLiveHistory(liveHistoryId, parseData?.liveUserObjId);

        // Emit requestedUpdated to all sockets in the live room
        io.in(liveHistoryId).emit("requestedUpdated", requestList);

        // Emit directly to the target user's personal global room
        io.in("globalRoom:" + targetUserId).emit("requestedUpdated", requestList);

        // AND emit directly to the host's personal global room!
        if (hostUserId && hostUserId !== targetUserId) {
          io.in("globalRoom:" + hostUserId).emit("requestedUpdated", requestList);
        }
      } catch (err) {
        console.error("Error in callJoinRequest socket event:", err);
      }
    });

    socket.on("removeCallJoinRequest", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        console.log("SOCKET: removeCallJoinRequest received:", parseData);

        if (liveHistoryId && liveCoHostRequests.has(liveHistoryId)) {
          socket.join(liveHistoryId);
          const roomRequests = liveCoHostRequests.get(liveHistoryId);
          if (targetUserId) {
            roomRequests.delete(targetUserId);
          }
          const requestList = Array.from(roomRequests.values());
          const hostUserId = await getHostUserIdForLiveHistory(liveHistoryId, parseData?.liveUserObjId);

          io.in(liveHistoryId).emit("requestedUpdated", requestList);
          if (targetUserId) {
            io.in("globalRoom:" + targetUserId).emit("requestedUpdated", requestList);
          }
          if (hostUserId && hostUserId !== targetUserId) {
            io.in("globalRoom:" + hostUserId).emit("requestedUpdated", requestList);
          }
        }
      } catch (err) {
        console.error("Error in removeCallJoinRequest socket event:", err);
      }
    });

    socket.on("addParticipantToCallJoin", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        console.log("SOCKET: addParticipantToCallJoin received:", parseData);

        if (!liveHistoryId || !targetUserId) return;

        socket.join(liveHistoryId);

        // Remove from requests list
        let existingReq = {};
        if (liveCoHostRequests.has(liveHistoryId)) {
          existingReq = liveCoHostRequests.get(liveHistoryId).get(targetUserId) || {};
          liveCoHostRequests.get(liveHistoryId).delete(targetUserId);
          const requestList = Array.from(liveCoHostRequests.get(liveHistoryId).values());
          io.in(liveHistoryId).emit("requestedUpdated", requestList);
          io.in("globalRoom:" + targetUserId).emit("requestedUpdated", requestList);
        }

        // Add to active participants
        if (!liveCoHostParticipants.has(liveHistoryId)) {
          liveCoHostParticipants.set(liveHistoryId, new Map());
        }
        const roomParticipants = liveCoHostParticipants.get(liveHistoryId);
        roomParticipants.set(targetUserId, {
          ...existingReq,
          ...parseData,
          agoraUid: parseData.agoraUid || `${targetUserId}_call`,
          isAccepted: true,
          isRequested: false,
        });

        const participantList = Array.from(roomParticipants.values());
        const hostUserId = await getHostUserIdForLiveHistory(liveHistoryId, parseData?.liveUserObjId);

        // Emit participantsUpdated to live room, participant, and host
        io.in(liveHistoryId).emit("participantsUpdated", participantList);
        io.in("globalRoom:" + targetUserId).emit("participantsUpdated", participantList);
        if (hostUserId && hostUserId !== targetUserId) {
          io.in("globalRoom:" + hostUserId).emit("participantsUpdated", participantList);
        }

        // Update DB LiveUser liveType to 2 (Multi-live)
        if (parseData.liveUserObjId) {
          LiveUser.findByIdAndUpdate(parseData.liveUserObjId, { $set: { liveType: 2 } }).catch(e => console.log(e));
        }
      } catch (err) {
        console.error("Error in addParticipantToCallJoin socket event:", err);
      }
    });

    socket.on("leftParticipantOfCallJoin", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        console.log("SOCKET: leftParticipantOfCallJoin received:", parseData);

        if (!liveHistoryId) return;

        socket.join(liveHistoryId);

        if (liveCoHostParticipants.has(liveHistoryId)) {
          const roomParticipants = liveCoHostParticipants.get(liveHistoryId);
          if (targetUserId) {
            roomParticipants.delete(targetUserId);
          }
          const participantList = Array.from(roomParticipants.values());
          const hostUserId = await getHostUserIdForLiveHistory(liveHistoryId, parseData?.liveUserObjId);

          io.in(liveHistoryId).emit("participantsUpdated", participantList);
          if (targetUserId) {
            io.in("globalRoom:" + targetUserId).emit("participantsUpdated", participantList);
          }
          if (hostUserId && hostUserId !== targetUserId) {
            io.in("globalRoom:" + hostUserId).emit("participantsUpdated", participantList);
          }

          if (participantList.length === 0 && parseData.liveUserObjId) {
            LiveUser.findByIdAndUpdate(parseData.liveUserObjId, { $set: { liveType: 1 } }).catch(e => console.log(e));
          }
        }
      } catch (err) {
        console.error("Error in leftParticipantOfCallJoin socket event:", err);
      }
    });

    socket.on("kickFromLiveRoom", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString().trim();
        const targetUserId = parseData?.targetUserId?.toString().trim();
        const hostUserId = parseData?.hostUserId?.toString().trim();
        if (!liveHistoryId || !targetUserId || !hostUserId) return;

        const [liveUser, liveHistoryDoc] = await Promise.all([
          LiveUser.findOne({ liveHistoryId }),
          LiveHistory.findById(liveHistoryId).select("userId totalUser").lean().catch(() => null),
        ]);

        const actualHostId = (liveUser?.userId || liveHistoryDoc?.userId || "").toString();
        if (!actualHostId || actualHostId !== hostUserId || targetUserId === actualHostId) {
          return;
        }

        if (liveCoHostParticipants.has(liveHistoryId)) {
          const roomParticipants = liveCoHostParticipants.get(liveHistoryId);
          roomParticipants.delete(targetUserId);
          const participantList = Array.from(roomParticipants.values());
          io.in(liveHistoryId).emit("participantsUpdated", participantList);
          io.in("globalRoom:" + actualHostId).emit("participantsUpdated", participantList);
          if (participantList.length === 0 && liveUser?._id) {
            LiveUser.findByIdAndUpdate(liveUser._id, { $set: { liveType: 1 } }).catch(() => null);
          }
        }

        if (liveCoHostRequests.has(liveHistoryId)) {
          const reqs = liveCoHostRequests.get(liveHistoryId);
          if (reqs.has(targetUserId)) {
            reqs.delete(targetUserId);
            io.in(liveHistoryId).emit("requestedUpdated", Array.from(reqs.values()));
          }
        }

        await LiveView.deleteMany({ userId: targetUserId, liveHistoryId }).catch(() => null);

        const rawRemaining = await LiveView.find({ liveHistoryId }).lean();
        const remMap = new Map();
        rawRemaining.forEach((v) => {
          const uid = (v?.userId || v?._id || "").toString();
          if (uid && uid !== actualHostId && !remMap.has(uid)) remMap.set(uid, v);
        });
        const remainingViewers = Array.from(remMap.values());
        const storedCount = Math.max(
          remainingViewers.length,
          liveHistoryDoc?.totalUser || 0,
          liveUser?.view || 0,
          getRoomJoinedViewerCount(liveHistoryId)
        );

        const kickPayload = {
          liveHistoryId,
          targetUserId,
          hostUserId: actualHostId,
        };
        io.in("globalRoom:" + targetUserId).emit("kickedFromLiveRoom", kickPayload);
        io.in(liveHistoryId).emit("kickedFromLiveRoom", kickPayload);
        io.in(liveHistoryId).emit("listLiveViewers", remainingViewers);
        io.in(liveHistoryId).emit("lessView", storedCount);
        io.in("globalRoom:" + actualHostId).emit("listLiveViewers", remainingViewers);
        io.in("globalRoom:" + actualHostId).emit("lessView", storedCount);
      } catch (err) {
        console.error("Error in kickFromLiveRoom socket event:", err);
      }
    });

    socket.on("updateMuteStatus", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        if (liveHistoryId && targetUserId) {
          if (!liveRoomMuteState.has(liveHistoryId)) {
            liveRoomMuteState.set(liveHistoryId, new Map());
          }
          const isMuteBool = Boolean(parseData?.isMute);
          liveRoomMuteState.get(liveHistoryId).set(targetUserId, isMuteBool);
          io.in(liveHistoryId).emit("updateMuteStatus", {
            liveHistoryId,
            userId: targetUserId,
            isMute: isMuteBool,
          });
        }
        if (liveHistoryId && liveCoHostParticipants.has(liveHistoryId)) {
          const p = liveCoHostParticipants.get(liveHistoryId).get(targetUserId);
          if (p) p.isMute = parseData.isMute;
          io.in(liveHistoryId).emit("participantsUpdated", Array.from(liveCoHostParticipants.get(liveHistoryId).values()));
        }
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("updateCameraStatus", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        const targetUserId = parseData?.userId?.toString();
        if (liveHistoryId && liveCoHostParticipants.has(liveHistoryId)) {
          const p = liveCoHostParticipants.get(liveHistoryId).get(targetUserId);
          if (p) p.isCameraEnabled = parseData.isCameraEnabled;
          io.in(liveHistoryId).emit("participantsUpdated", Array.from(liveCoHostParticipants.get(liveHistoryId).values()));
        }
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("updateLiveType", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        if (liveHistoryId) {
          io.in(liveHistoryId).emit("updateLiveType", parseData);
        }
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("updateHostCameraStatus", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const liveHistoryId = parseData?.liveHistoryId?.toString();
        if (liveHistoryId) {
          io.in(liveHistoryId).emit("updateHostCameraStatus", parseData?.isCameraEnabled ?? true);
        }
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("getDailyLiveTime", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const targetUserId = (parseData?.userId || "").toString().trim();
        const today = (parseData?.dateKey || moment().tz("Asia/Kolkata").format("YYYY-MM-DD")).toString().trim();
        if (!targetUserId) return;
        const u = await User.findById(targetUserId).select("dailyLiveSeconds dailyLiveDate").lean();
        const storedSeconds = (u && u.dailyLiveDate === today) ? Number(u.dailyLiveSeconds || 0) : 0;
        socket.emit("dailyLiveTime", {
          userId: targetUserId,
          dateKey: today,
          dailyLiveSeconds: storedSeconds,
        });
      } catch (err) {
        console.error("getDailyLiveTime error:", err);
      }
    });

    socket.on("updateDailyLiveTime", async (data) => {
      try {
        const parseData = typeof data === "string" ? JSON.parse(data) : data;
        const targetUserId = (parseData?.userId || "").toString().trim();
        const today = (parseData?.dateKey || moment().tz("Asia/Kolkata").format("YYYY-MM-DD")).toString().trim();
        const nextSeconds = Math.max(0, Number(parseData?.dailyLiveSeconds || 0));
        if (!targetUserId) return;
        const existing = await User.findById(targetUserId).select("dailyLiveSeconds dailyLiveDate").lean();
        const finalSeconds = (existing && existing.dailyLiveDate === today)
          ? Math.max(Number(existing.dailyLiveSeconds || 0), nextSeconds)
          : nextSeconds;
        await User.findByIdAndUpdate(targetUserId, {
          $set: {
            dailyLiveDate: today,
            dailyLiveSeconds: finalSeconds,
          },
        });
      } catch (err) {
        console.error("updateDailyLiveTime error:", err);
      }
    });

    socket.on("endLive", async (data) => {
    console.log("data in endLive: ", data);

    const parsedData = typeof data === "string" ? JSON.parse(data) : data;
    console.log("parsedData in endLive: ", parsedData);

    const liveHistoryIdStr = (parsedData?.liveHistoryId || "").toString();
    const fallbackUserIdStr = (parsedData?.userId || "").toString();

    if (liveHistoryIdStr) {
      io.in(liveHistoryIdStr).emit("endLive", data);
      liveCoHostRequests.delete(liveHistoryIdStr);
      liveCoHostParticipants.delete(liveHistoryIdStr);
      liveRoomJoinedViewers.delete(liveHistoryIdStr);
      liveRoomMuteState.delete(liveHistoryIdStr);
    }

    try {
      const [user, liveHistory, liveUserDoc] = await Promise.all([
        liveHistoryIdStr
          ? User.findOne({ $or: [{ liveHistoryId: liveHistoryIdStr }, ...(fallbackUserIdStr ? [{ _id: fallbackUserIdStr }] : [])] })
          : (fallbackUserIdStr ? User.findById(fallbackUserIdStr) : Promise.resolve(null)),
        liveHistoryIdStr ? LiveHistory.findById(liveHistoryIdStr) : Promise.resolve(null),
        liveHistoryIdStr ? LiveUser.findOne({ liveHistoryId: liveHistoryIdStr }).lean() : Promise.resolve(null),
      ]);

      const resolvedUserId = (user?._id || liveUserDoc?.userId || liveHistory?.userId || fallbackUserIdStr || "").toString();

      if (liveHistory) {
        const endTime = moment().tz("Asia/Kolkata").format();
        const start = moment.tz(liveHistory.startTime, "Asia/Kolkata");
        const end = moment.tz(endTime, "Asia/Kolkata");
        liveHistory.endTime = endTime;
        liveHistory.duration = moment.utc(end.diff(start)).format("HH:mm:ss");
        await liveHistory.save().catch(() => null);
      }

      const cleanupPromises = [];
      if (resolvedUserId) {
        const userUpdate = { isLive: false, liveHistoryId: null };
        if (parsedData?.dailyLiveSeconds !== undefined && parsedData?.dailyLiveSeconds !== null) {
          const today = (parsedData?.dateKey || moment().tz("Asia/Kolkata").format("YYYY-MM-DD")).toString().trim();
          const nextSeconds = Math.max(0, Number(parsedData.dailyLiveSeconds || 0));
          const existingSeconds = (user && user.dailyLiveDate === today) ? Number(user.dailyLiveSeconds || 0) : 0;
          userUpdate.dailyLiveDate = today;
          userUpdate.dailyLiveSeconds = Math.max(existingSeconds, nextSeconds);
        }
        cleanupPromises.push(
          User.findOneAndUpdate({ _id: resolvedUserId }, { $set: userUpdate }, { new: true }),
          LiveUser.deleteMany({ userId: resolvedUserId }),
        );
      }
      if (liveHistoryIdStr) {
        cleanupPromises.push(
          LiveUser.deleteMany({ liveHistoryId: liveHistoryIdStr }),
          LiveView.deleteMany({ liveHistoryId: liveHistoryIdStr }),
          TopGifter.deleteMany({ liveHistoryId: liveHistoryIdStr }),
        );
      }
      await Promise.all(cleanupPromises);

      console.log("liveUser and related liveView deleted in endLive");

      // Broadcast globally so Home/Audio/PK lists update immediately
      io.emit("liveUserLeft", {
        userId: resolvedUserId,
        liveHistoryId: liveHistoryIdStr,
      });

      if (liveHistoryIdStr) {
        const roomSockets = await io.in(liveHistoryIdStr).fetchSockets();
        roomSockets?.length ? io.socketsLeave(liveHistoryIdStr) : console.log("sockets not able to leave in endLive");
      }
    } catch (error) {
      console.error("Error in endLive:", error);
    }
  });

  socket.on("disconnect", async (reason) => {
    console.log(`socket disconnect ===============`, id, socket?.id, reason);
    if (id) {
      for (const [liveHistoryId, participants] of liveCoHostParticipants.entries()) {
        if (participants.has(id)) {
          participants.delete(id);
          const participantList = Array.from(participants.values());
          io.in(liveHistoryId).emit("participantsUpdated", participantList);
          console.log(`[Disconnected user] Removed co-host ${id} from liveHistoryId ${liveHistoryId}`);
        }
      }
      for (const [liveHistoryId, requests] of liveCoHostRequests.entries()) {
        if (requests.has(id)) {
          requests.delete(id);
          io.in(liveHistoryId).emit("requestedUpdated", Array.from(requests.values()));
        }
      }
    }

    if (globalRoom) {
      const remainingGlobalSockets = await io.in(globalRoom).fetchSockets();

      if (remainingGlobalSockets?.length == 0) {
        const userId = new mongoose.Types.ObjectId(id);

        const user = await User.findById(userId);
        if (user) {
          // Check if the user was a viewer in a live room
          try {
            const viewerEntries = await LiveView.find({ userId }).lean();

            if (viewerEntries.length > 0) {
              await LiveView.deleteMany({ userId });
              const affectedRoomIds = [...new Set(viewerEntries.map((e) => e.liveHistoryId?.toString()).filter(Boolean))];

              for (const liveHistoryId of affectedRoomIds) {
                console.log(`[Disconnected user] Removing user ${userId} from LiveView of liveHistoryId ${liveHistoryId}`);

                const [rawRemainingViewers, hostLiveUser, hostHistory] = await Promise.all([
                  LiveView.find({ liveHistoryId }).lean(),
                  LiveUser.findOne({ liveHistoryId }).select("userId").lean(),
                  LiveHistory.findById(liveHistoryId).select("userId totalUser").lean(),
                ]);
                const hostIdStr = (hostLiveUser?.userId || hostHistory?.userId || "").toString();
                const remMap = new Map();
                rawRemainingViewers.forEach((v) => {
                  const uid = (v?.userId || v?._id || "").toString();
                  if (uid && uid !== hostIdStr && !remMap.has(uid)) remMap.set(uid, v);
                });
                const remainingViewers = Array.from(remMap.values());
                const activeCount = remainingViewers.length;
                const updatedViewCount = Math.max(activeCount, hostHistory?.totalUser || 0, getRoomJoinedViewerCount(liveHistoryId));

                await LiveUser.updateOne({ liveHistoryId }, { $max: { view: updatedViewCount } });

                io.in(liveHistoryId.toString()).emit("lessView", updatedViewCount);
                io.in(liveHistoryId.toString()).emit("listLiveViewers", remainingViewers);

                if (hostIdStr) {
                  io.in("globalRoom:" + hostIdStr).emit("lessView", updatedViewCount);
                  io.in("globalRoom:" + hostIdStr).emit("listLiveViewers", remainingViewers);
                }

                io.emit("liveUserViewUpdate", {
                  liveHistoryId: liveHistoryId.toString(),
                  userId: hostIdStr,
                  view: updatedViewCount,
                });

                const socketCount = io.sockets.adapter.rooms.get(liveHistoryId.toString())?.size || 0;
                console.log(`[Disconnected user] Emitted lessView (${updatedViewCount}) to ${socketCount} sockets`);
              }
            } else {
              console.log(`[Disconnected user] User ${userId} was not a viewer in any live`);
            }
          } catch (err) {
            console.error("❌ Error while handling lessView on disconnect:", err);
          }

          // Check if the user joined pk
          const liveUserDoc = await LiveUser.findOne({ userId: user._id });
          if (liveUserDoc?.isPkMode && liveUserDoc?.pkConfig) {
            console.log("PK running - ending due to disconnect");

            const pk = liveUserDoc.pkConfig;
            const isHost1 = pk.host1Id?.toString() === user._id.toString();
            const opponentId = isHost1 ? pk.host2Id : pk.host1Id;

            const opponentLiveUser = await LiveUser.findOne({ userId: opponentId }).lean();
            console.log("opponentLiveUser in disconnect globalRoom: ", opponentLiveUser?._id);

            const combinedRank = (pk.localRank || 0) + (pk.remoteRank || 0);
            const winnerFullPoints = combinedRank > 0 ? combinedRank : 100;

            if (user.liveHistoryId) {
              io.in(user.liveHistoryId.toString()).emit("pkEndedByDisconnect", {
                reason: "disconnect",
              });

              const sockets = await io.in(user.liveHistoryId.toString()).fetchSockets();
              console.log("sockets found in pkEndedByDisconnect [1]", sockets?.length);
            }

            if (opponentLiveUser) {
              const oppTerminatePayload = {
                isManualMode: true,
                isForfeit: true,
                pkEndUserId: user._id.toString(),
                data: {
                  ...opponentLiveUser,
                  pkConfig: {
                    ...(opponentLiveUser.pkConfig || {}),
                    isWinner: 2,
                    localRank: winnerFullPoints,
                    remoteRank: 0,
                  },
                },
                winner: opponentLiveUser.pkConfig?.host1Details || { userId: opponentId },
              };
              if (opponentLiveUser.liveHistoryId) {
                io.in(opponentLiveUser.liveHistoryId.toString()).emit("terminatePkBattle", oppTerminatePayload);
                io.in(opponentLiveUser.liveHistoryId.toString()).emit("pkEndedByDisconnect", {
                  reason: "opponent_disconnect",
                });
              }
              if (opponentId) {
                io.in("globalRoom:" + opponentId.toString()).emit("terminatePkBattle", oppTerminatePayload);
              }
            }

            // Also emit directly to both streamers personal global rooms and update DB
            io.in("globalRoom:" + user._id.toString()).emit("pkEndedByDisconnect", { reason: "disconnect" });
            if (opponentId) {
              io.in("globalRoom:" + opponentId.toString()).emit("pkEndedByDisconnect", { reason: "opponent_disconnect" });
              LiveUser.updateOne({ userId: opponentId }, { $set: { isPkMode: false, isPkRound: false, pkId: null, pkEndTime: null, liveType: 1 } }).catch(e => console.log(e));
            }
            io.emit("pkMatchEnded", { userId: user._id.toString(), liveHistoryId: (user.liveHistoryId || "").toString() });
          }

          if (user.isLive) {
            const disconnectedHistoryId = user.liveHistoryId;
            const liveHistory = disconnectedHistoryId ? await LiveHistory.findById(disconnectedHistoryId) : null;
            console.log("liveHistory in disconnect globalRoom: ", liveHistory);

            if (liveHistory) {
              const endTime = moment().tz("Asia/Kolkata").format();
              const start = moment.tz(liveHistory.startTime, "Asia/Kolkata");
              const end = moment.tz(endTime, "Asia/Kolkata");
              const duration = moment.utc(end.diff(start)).format("HH:mm:ss");

              liveHistory.endTime = endTime;
              liveHistory.duration = duration;
              await liveHistory.save().catch(() => null);
            }

            await Promise.all([
              User.findOneAndUpdate({ _id: user._id }, { $set: { isOnline: false, isLive: false, liveHistoryId: null } }, { new: true }),
              LiveUser.deleteMany({ userId: user._id }),
              ...(disconnectedHistoryId ? [
                LiveView.deleteMany({ liveHistoryId: disconnectedHistoryId }),
                TopGifter.deleteMany({ liveHistoryId: disconnectedHistoryId }),
              ] : []),
            ]);

            if (disconnectedHistoryId) {
              io.in(disconnectedHistoryId.toString()).emit("endLive", JSON.stringify({ liveHistoryId: disconnectedHistoryId.toString(), userId: user._id.toString() }));
            }
            io.emit("liveUserLeft", {
              userId: user._id.toString(),
              liveHistoryId: (disconnectedHistoryId || "").toString(),
            });

            console.log("liveUser and related liveView deleted in disconnect");
          }

          if (user?.liveHistoryId) {
            const sockets = await io.in(user.liveHistoryId.toString()).fetchSockets();
            sockets?.length ? io.socketsLeave(user.liveHistoryId.toString()) : console.log("sockets not able to leave in disconnect");
          }
        }
      }
    }
  });
});
