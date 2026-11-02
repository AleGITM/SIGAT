const express = require("express");

const router = express.Router();

router.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "API de SIGAT funcionando correctamente"
  });
});

module.exports = router;