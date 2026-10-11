import { createBrowserRouter } from "react-router";

import { AppShell } from "../components/layout/AppShell";
import { HomePage } from "../routes/HomePage";
import { NotFoundPage } from "../routes/NotFoundPage";
import { RoomPage } from "../routes/RoomPage";
import { RouteErrorPage } from "../routes/RouteErrorPage";
import { SettingsPage } from "../routes/SettingsPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "rooms/:roomId", element: <RoomPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
