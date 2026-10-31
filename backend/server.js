const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    message: "API de SIGAT funcionando correctamente"
  });
});

app.listen(PORT, () => {
  console.log(`Servidor SIGAT iniciado en http://localhost:${PORT}`);
});