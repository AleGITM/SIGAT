const express = require("express");
const cors = require("cors");
require("dotenv").config();

const healthRoutes = require("./routes/health.routes");

const app = express();
const PORT = process.env.PORT || 3000;

// Middlewares
app.use(cors());
app.use(express.json());

// Rutas
app.use("/api", healthRoutes);

// Inicio del servidor
app.listen(PORT, () => {
  console.log(`Servidor SIGAT iniciado en http://localhost:${PORT}`);
});
