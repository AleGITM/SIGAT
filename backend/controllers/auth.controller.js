const { send } = require("../middleware/http");

function authController(auth) {
  const cookie = { httpOnly:true, secure:Boolean(auth.secureCookies), sameSite:"strict", path:"/api" };
  function issue(req, res, session) {
    res.cookie("sigat_session",session.token,{...cookie,maxAge:session.expiresIn*1000});
    res.vary("X-SIGAT-Session");
    send(res, req.get("X-SIGAT-Session") === "cookie"
      ? { user: session.user, expiresIn: session.expiresIn, expiresAt: session.expiresAt, serverTime: Date.now() }
      : session);
  }
  return {
    async login(req, res) {
      res.set("Cache-Control", "no-store");
      const session = await auth.login(req.input.body);
      issue(req, res, session);
    },
    async changePassword(req, res) {
      res.set("Cache-Control", "no-store");
      const session = await auth.changePassword(req.user, req.sessionId, req.input.body);
      issue(req, res, session);
    },
    async logout(req,res) {
      await auth.logout(req.user.id,req.sessionId);
      res.clearCookie("sigat_session",cookie);
      res.set("Cache-Control","no-store");
      send(res,null);
    },
    async session(req, res) {
      res.set("Cache-Control", "no-store");
      const debeCambiarClave = await auth.mustChangePassword(req.user.id);
      send(res, { ...req.user, debeCambiarClave, expiresAt: req.sessionExpiresAt, serverTime: Date.now() });
    },
  };
}

module.exports = { authController };
