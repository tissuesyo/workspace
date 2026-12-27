import { defineRemoteApp } from "@workspace/sdk/react";
import { ChatView } from "../features/ChatView.tsx";
import { messages } from "./messages.ts";
import "../styles.css";

export default defineRemoteApp({
  id: "chat",
  version: __MODULE_VERSION__,
  messages,
  View: ChatView,
});
