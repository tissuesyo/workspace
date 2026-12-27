import { defineRemoteApp } from "@workspace/sdk/react";
import { CalendarView } from "../features/CalendarView.tsx";
import { messages } from "./messages.ts";
import "../styles.css";

export default defineRemoteApp({
  id: "calendar",
  version: __MODULE_VERSION__,
  messages,
  View: CalendarView,
});
