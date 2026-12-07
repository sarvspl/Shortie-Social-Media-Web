//express
const express = require("express");
const route = express.Router();

const checkAccessWithSecretKey = require("../../checkAccess");

//controller
const liveUserController = require("../../controllers/client/liveUser.controller");

//live the user
route.post("/live", checkAccessWithSecretKey(), liveUserController.liveUser);

//get live user list
route.get("/getliveUserList", checkAccessWithSecretKey(), liveUserController.getliveUserList);

//get pk request
route.get("/fetchPkInvitations", checkAccessWithSecretKey(), liveUserController.fetchPkInvitations);

//get live summary
route.get("/fetchLiveAnalytics", checkAccessWithSecretKey(), liveUserController.fetchLiveAnalytics);

//get PK Super League rankings
route.get("/fetchPkSuperLeague", checkAccessWithSecretKey(), liveUserController.fetchPkSuperLeague);

//get Hour Star Board rankings
route.get("/fetchHourStarBoard", checkAccessWithSecretKey(), liveUserController.fetchHourStarBoard);

module.exports = route;
