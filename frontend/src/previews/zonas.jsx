import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "../App";
import AuthProvider from "../context/AuthContext.jsx";
import "../index.css";
import "../App.css";

// Compatibilidad con enlaces antiguos: App redirige a /zonas dentro del router.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
      <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
