import { createBrowserRouter } from "react-router";

import { AppShell } from "../components/layout/AppShell";
import { GuestOnly } from "../features/auth/GuestOnly";
import { RequireAuth } from "../features/auth/RequireAuth";
import { HomePage } from "../routes/HomePage";
import { LoginPage } from "../routes/LoginPage";
import { NotificationsPage } from "../routes/NotificationsPage";
import { NotFoundPage } from "../routes/NotFoundPage";
import { PeoplePage } from "../routes/PeoplePage";
import { RegisterPage } from "../routes/RegisterPage";
import { RoomPage } from "../routes/RoomPage";
import { RouteErrorPage } from "../routes/RouteErrorPage";
import { SettingsPage } from "../routes/SettingsPage";

export const router = createBrowserRouter([
  {
    element: <GuestOnly />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: "login", element: <LoginPage /> },
      { path: "register", element: <RegisterPage /> },
    ],
  },
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <HomePage /> },
          { path: "people", element: <PeoplePage /> },
          { path: "notifications", element: <NotificationsPage /> },
          { path: "rooms/:roomId", element: <RoomPage /> },
          { path: "settings", element: <SettingsPage /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
