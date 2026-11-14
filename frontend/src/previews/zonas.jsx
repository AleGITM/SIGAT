import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import SiteLayout from "../components/SiteLayout";
import Zonas from "../pages/Zonas";
import AuthProvider from "../context/AuthContext.jsx";
import "../index.css";
import "../App.css";

// Entrada independiente para revisar la página sin modificar las rutas de App.jsx.
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="*" element={<Zonas />} />
        </Route>
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
