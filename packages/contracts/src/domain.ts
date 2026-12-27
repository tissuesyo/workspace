export interface ItemList<T> {
  items: T[];
}

export interface Message {
  id: string;
  text: string;
  authorDisplayName: string;
  createdAt: string;
}

export interface DriveFile {
  id: string;
  name: string;
  sizeBytes: number;
  createdAt: string;
}

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  createdAt: string;
}

export interface Me {
  id: string;
  displayName: string;
  roles: string[];
  csrfToken: string;
}

export type DashboardSection = { status: "ok"; count: number } | { status: "unavailable" };

export interface Dashboard {
  sections: Record<string, DashboardSection>;
}

/** Limits from API_CONTRACT.md. The API enforces them; the UI uses them for early feedback. */
export const LIMITS = {
  messageText: 1000,
  fileName: 128,
  fileSizeBytes: 10_485_760,
  taskTitle: 200,
} as const;
