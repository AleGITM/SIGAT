
import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider, ScrollRestoration } from "react-router-dom";
import App from "./App";
import AuthProvider from "./context/AuthContext.jsx";
import PortfolioProvider from "./context/PortfolioProvider";
import "./index.css";

const router = createBrowserRouter([{
  path: "*",
  element: <AuthProvider><PortfolioProvider><App /></PortfolioProvider><ScrollRestoration /></AuthProvider>,
}]);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode><RouterProvider router={router} /></React.StrictMode>,
);
