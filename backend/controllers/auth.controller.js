const { send } = require("../middleware/http");

function authController(auth) {
  const cookie = { httpOnly:true, secure:Boolean(auth.secureCookies), sameSite:"strict", path:"/api" };
  return {
    async login(req, res) {
      res.set("Cache-Control", "no-store");
      const session = await auth.login(req.input.body);
      res.cookie("sigat_session",session.token,{...cookie,maxAge:session.expiresIn*1000});
      res.vary("X-SIGAT-Session");
      send(res, req.get("X-SIGAT-Session") === "cookie"
        ? { user: session.user, expiresIn: session.expiresIn, expiresAt: session.expiresAt, serverTime: Date.now() }
        : session);
    },
    async logout(req,res) {
      await auth.logout(req.user.id,req.sessionId);
      res.clearCookie("sigat_session",cookie);
      res.set("Cache-Control","no-store");
      send(res,null);
    },
    session(req, res) {
      res.set("Cache-Control", "no-store");
      send(res, { ...req.user, expiresAt: req.sessionExpiresAt, serverTime: Date.now() });
    },
  };
}

module.exports = { authController };
