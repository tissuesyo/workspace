// Development adapter for this module alone. The federated entry is src/app/App.tsx.
// Run `pnpm start:local` first: vite forwards /api to it.
import type { Me } from "@workspace/contracts";
import { createApiClient } from "@workspace/sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router";
import App from "./app/App.tsx";
import "./standalone.css";

let csrfToken: string | null = null;
const api = createApiClient({ getCsrfToken: () => csrfToken });
const me = await api.get<Me>("/api/me");
csrfToken = me.csrfToken;

function Standalone() {
  const navigate = useNavigate();
  return (
    <App
      basePath="/calendar"
      workspace={{
        api,
        user: { id: me.id, displayName: me.displayName, roles: me.roles },
        locale: "zh-TW",
        theme: "light",
        navigate: (path) => void navigate(path),
      }}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/calendar/*" element={<Standalone />} />
        <Route path="*" element={<Navigate to="/calendar" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
