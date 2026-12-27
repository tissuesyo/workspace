import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LIMITS,
  TASK_STATUSES,
  type ItemList,
  type Task,
  type TaskStatus,
} from "@workspace/contracts";
import { isApiError } from "@workspace/sdk";
import { useRemote } from "@workspace/sdk/react";
import { Button, cn, Input, StatePanel } from "@workspace/ui";
import { Plus } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { NavLink, Route, Routes, useParams } from "react-router";

const KEY = ["task", "tasks"];
const PATH = "/api/task/tasks";

function TaskList() {
  const { api, t, basePath } = useRemote();
  const client = useQueryClient();
  const { status } = useParams();
  const [title, setTitle] = useState("");
  const [invalid, setInvalid] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: KEY });
  const query = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api.get<ItemList<Task>>(PATH, signal),
  });
  const create = useMutation({
    mutationFn: (body: { title: string }) => api.post<Task>(PATH, body),
    onSuccess: () => {
      setTitle("");
      return refresh();
    },
  });
  const change = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      api.patch<Task>(`${PATH}/${id}`, { status }),
    onSuccess: refresh,
  });
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = title.trim();
    const bad = value.length < 1 || value.length > LIMITS.taskTitle;
    setInvalid(bad);
    if (!bad) create.mutate({ title: value });
  };
  const items = query.data?.items.filter((task) => !status || task.status === status) ?? [];

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <div className="flex gap-2">
          <Input
            aria-label={t("newTask")}
            aria-invalid={invalid}
            placeholder={t("placeholder")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Button type="submit" disabled={create.isPending}>
            <Plus aria-hidden />
            {t("add")}
          </Button>
        </div>
        {(invalid || create.isError || change.isError) && (
          <p role="alert" className="text-sm text-destructive">
            {t(invalid ? "invalid" : "saveError")}
          </p>
        )}
      </form>
      <nav aria-label={t("filter")} className="flex flex-wrap gap-1 border-b border-border">
        {([undefined, ...TASK_STATUSES] as const).map((value) => (
          <NavLink
            key={value ?? "all"}
            end
            to={value ? `${basePath}/${value}` : basePath}
            className={({ isActive }) =>
              cn(
                "-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground",
                isActive && "border-primary font-medium text-foreground",
              )
            }
          >
            {t(value ?? "all")}
          </NavLink>
        ))}
      </nav>
      {query.isPending ? (
        <StatePanel kind="loading" title={t("loading")} />
      ) : query.isError ? (
        <StatePanel
          kind="error"
          title={t(
            isApiError(query.error) && query.error.status === 403 ? "forbidden" : "loadError",
          )}
        >
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        </StatePanel>
      ) : items.length === 0 ? (
        <StatePanel kind="empty" title={t("empty")} />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {items.map((task) => (
            <li key={task.id} className="flex items-center gap-3 py-2">
              <span
                className={cn(
                  "min-w-0 flex-1 break-words",
                  task.status === "done" && "text-muted-foreground line-through",
                )}
              >
                {task.title}
              </span>
              <select
                aria-label={t("statusOf", { title: task.title })}
                className="h-10 rounded-md border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={task.status}
                disabled={change.isPending}
                onChange={(event) =>
                  change.mutate({ id: task.id, status: event.target.value as TaskStatus })
                }
              >
                {TASK_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TaskView() {
  return (
    <Routes>
      <Route index element={<TaskList />} />
      <Route path=":status" element={<TaskList />} />
    </Routes>
  );
}
