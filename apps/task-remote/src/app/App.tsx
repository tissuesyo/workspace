import { defineRemoteApp } from "@workspace/sdk/react";
import { TaskView } from "../features/TaskView.tsx";
import { messages } from "./messages.ts";
import "../styles.css";

export default defineRemoteApp({
  id: "task",
  version: __MODULE_VERSION__,
  messages,
  View: TaskView,
});
