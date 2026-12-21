const express = require("express");
const route = express.Router();
const checkAccessWithSecretKey = require("../../checkAccess");
const DailyTaskClientController = require("../../controllers/client/dailyTask.controller");

route.get("/list", checkAccessWithSecretKey(), DailyTaskClientController.getClientList);
route.post("/exchange", checkAccessWithSecretKey(), DailyTaskClientController.exchangeInaam);

module.exports = route;
