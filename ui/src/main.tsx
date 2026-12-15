import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { signIn } from "./auth";
import Automation from "./pages/Automation";
import Connections from "./pages/Connections";
import Dashboards from "./pages/Dashboards";
import DataSources from "./pages/DataSources";
import ExecPulse from "./pages/ExecPulse";
import Initiatives from "./pages/Initiatives";
import MyStatus from "./pages/MyStatus";
import Playground from "./pages/Playground";
import Slides from "./pages/Slides";
import Storyboard from "./pages/Storyboard";
import Teams from "./pages/Teams";
import Shell from "./Shell";
import "./theme.css";

const router = createBrowserRouter([{
  path: "/", element: <Shell />, children: [
    { index: true, element: <Navigate to="/exec" replace /> }, // demo: open on the richest page, not a new joiner's empty one
    { path: "initiatives", element: <Initiatives /> },
    { path: "dashboards", element: <Dashboards /> },
    { path: "automation", element: <Automation /> },
    { path: "status/:username", element: <MyStatus /> },
    { path: "playground", element: <Playground /> },
    { path: "slides", element: <Slides /> },
    { path: "storyboard", element: <Storyboard /> },
    { path: "exec", element: <ExecPulse /> },
    { path: "settings/connections", element: <Connections /> },
    { path: "settings/sources", element: <DataSources /> },
    { path: "settings/teams", element: <Teams /> },
    { path: "*", element: <Navigate to="/exec" replace /> },
  ],
}]);

signIn().then(() => createRoot(document.getElementById("root")!).render(
  <StrictMode><RouterProvider router={router} /></StrictMode>,
));
