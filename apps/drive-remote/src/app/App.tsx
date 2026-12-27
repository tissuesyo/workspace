import { defineRemoteApp } from "@workspace/sdk/react";
import { DriveView } from "../features/DriveView.tsx";
import { messages } from "./messages.ts";
import "../styles.css";

export default defineRemoteApp({
  id: "drive",
  version: __MODULE_VERSION__,
  messages,
  View: DriveView,
});
