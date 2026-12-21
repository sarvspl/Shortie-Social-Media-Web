const { LOGIN_TYPE } = require("../types/constant");

const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, default: "" },
    userName: { type: String, default: "" },
    image: { type: String, default: "" },
    isProfileImageBanned: { type: Boolean, default: false },
    gender: { type: String, default: "Female" },
    bio: { type: String, default: "" },
    age: { type: Number, default: 18 },

    countryFlagImage: { type: String, default: "" },
    country: { type: String, default: "" },
    ipAddress: { type: String, default: "" },

    coin: { type: Number, default: 0 },
    receivedCoin: { type: Number, default: 0 }, //receied coin when gift received through live and video
    purchasedCoin: { type: Number, default: 0 },
    receivedGift: { type: Number, default: 0 },

    totalWithdrawalCoin: { type: Number, default: 0 },
    totalWithdrawalAmount: { type: Number, default: 0 },

    uniqueId: { type: String, unique: true, default: "" },
    email: { type: String, default: "" },
    mobileNumber: { type: String, default: "" },
    loginType: { type: Number, enum: LOGIN_TYPE }, //1.mobileNumber 2.google 3.quick(identity) 4.apple
    identity: { type: String, default: "" },
    fcmToken: { type: String, default: null },

    isLive: { type: Boolean, default: false },
    liveHistoryId: { type: mongoose.Schema.Types.ObjectId, ref: "LiveHistory", default: null },
    dailyLiveSeconds: { type: Number, default: 0 },
    dailyLiveDate: { type: String, default: "" },

    isBlock: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: false },
    isFake: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },

    // VIP & Agent details
    isVip: { type: Boolean, default: false },
    vipTier: { type: String, default: "" },
    vipExpiry: { type: Date, default: null },
    agentRole: { type: String, default: "" }, // "", "agent", "diamond_agent"
    agencyCode: { type: String, default: "" },
    invitedByAgencyCode: { type: String, default: "" },
    hostList: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],

    date: { type: String, default: "" },
    lastlogin: { type: String, default: "" },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ isBlock: 1 });
userSchema.index({ isFake: 1 });
userSchema.index({ createdAt: -1 });

module.exports = mongoose.model("User", userSchema);
