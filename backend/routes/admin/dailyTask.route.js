const express = require("express");
const route = express.Router();
const checkAccessWithSecretKey = require("../../checkAccess");
const DailyTaskController = require("../../controllers/admin/dailyTask.controller");

route.get("/list", checkAccessWithSecretKey(), DailyTaskController.listAll);
route.post("/create", checkAccessWithSecretKey(), DailyTaskController.createItem);
route.patch("/update", checkAccessWithSecretKey(), DailyTaskController.updateItem);
route.patch("/toggle", checkAccessWithSecretKey(), DailyTaskController.toggleItem);
route.delete("/delete", checkAccessWithSecretKey(), DailyTaskController.deleteItem);

module.exports = route;
