import { Route, Routes } from "react-router-dom";

import { SettingsPage } from "@/pages/SettingsPage";
import { WorkspacePage } from "@/pages/WorkspacePage";

export default function App() {
  return (
    <Routes>
      <Route element={<WorkspacePage />} path="/" />
      <Route element={<SettingsPage />} path="/settings" />
    </Routes>
  );
}
