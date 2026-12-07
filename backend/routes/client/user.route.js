//express
const express = require("express");
const route = express.Router();

const checkAccessWithSecretKey = require("../../checkAccess");

//controller
const UserController = require("../../controllers/client/user.controller");

const validateFirebaseToken = require("../../middleware/verifyAuthToken.middleware");

//check the user is exists or not with loginType 3 quick(identity)
route.post("/checkUser", checkAccessWithSecretKey(), UserController.checkUser);

//user login or sign up
route.post("/loginOrSignUp", checkAccessWithSecretKey(), UserController.loginOrSignUp);

//update profile of the user
route.patch("/update", checkAccessWithSecretKey(), UserController.update);

//get user profile who login
route.get("/getProfile", checkAccessWithSecretKey(), UserController.getProfile);

//get user profile with total count of followers, total count of following and total count of videos and posts's likes (for own user profile)
route.get("/getUserProfile", checkAccessWithSecretKey(), UserController.getUserProfile);

//get user's coin
route.get("/getUserCoin", checkAccessWithSecretKey(), UserController.getUserCoin);

//get all reveived gift by user
route.get("/receviedGiftByUser", checkAccessWithSecretKey(), UserController.receviedGiftByUser);

//update password
route.patch("/updatePassword", checkAccessWithSecretKey(), UserController.updatePassword);

//set password
route.patch("/setPassword", checkAccessWithSecretKey(), UserController.setPassword);

//delete user account
route.delete("/deleteUserAccount", checkAccessWithSecretKey(), UserController.deleteUserAccount);

//verify username ( always be unique )
route.get("/validateUsername", checkAccessWithSecretKey(), UserController.validateUsername);

//generate caption/hashTag
route.get("/generateMediaTags", checkAccessWithSecretKey(), UserController.generateMediaTags);

//user login and sign up ( web )
route.post("/signInOrRegister", checkAccessWithSecretKey(), validateFirebaseToken, UserController.signInOrRegister);

//retrieves users sorted by followers ( web )
route.get("/getUsersByFollowers", checkAccessWithSecretKey(), UserController.getUsersByFollowers);

//get popular users by gifts, rewards, coins
route.get("/getPopularUsers", checkAccessWithSecretKey(), UserController.getPopularUsers);

//get list of distinct countries from all registered users
route.get("/getUserCountries", checkAccessWithSecretKey(), UserController.getUserCountries);

//reset allen coins and comments
route.post("/resetAllenCoinsAndComments", checkAccessWithSecretKey(), UserController.resetAllenCoinsAndComments);


//get user profile with total count of followers, total count of following and total count of videos and posts's likes (for guest user who is not login) ( web )
route.get("/getUserProfileByGuest", checkAccessWithSecretKey(), UserController.getUserProfileByGuest);

//activate VIP membership with coins
route.post("/activateVip", checkAccessWithSecretKey(), UserController.activateVip);

//agent actions (Add Host, Invite Agency, Diamond Agent)
route.post("/agentAction", checkAccessWithSecretKey(), UserController.agentAction);

module.exports = route;
