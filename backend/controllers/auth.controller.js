const { send } = require("../middleware/http");

function authController(auth) {
  return {
    async login(req, res) {
      res.set("Cache-Control", "no-store");
      send(res, await auth.login(req.input.body));
    },
    session(req, res) {
      res.set("Cache-Control", "no-store");
      send(res, req.user);
    },
  };
}

module.exports = { authController };
