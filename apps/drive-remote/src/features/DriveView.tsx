import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LIMITS, type DriveFile, type ItemList } from "@workspace/contracts";
import { isApiError } from "@workspace/sdk";
import { useRemote } from "@workspace/sdk/react";
import { Button, Dialog, DialogContent, DialogTrigger, Input, StatePanel } from "@workspace/ui";
import { File, Plus, Trash2 } from "lucide-react";
import { useState, type SubmitEvent } from "react";

const KEY = ["drive", "files"];
const PATH = "/api/drive/files";

function AddFile() {
  const { api, t } = useRemote();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const add = useMutation({
    mutationFn: (body: { name: string; sizeBytes: number }) => api.post<DriveFile>(PATH, body),
    onSuccess: () => {
      setOpen(false);
      return client.invalidateQueries({ queryKey: KEY });
    },
  });
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const size = String(data.get("size")).trim();
    const sizeBytes = Math.round(Number(size) * 1024);
    const bad =
      name.length < 1 ||
      name.length > LIMITS.fileName ||
      size === "" ||
      !(sizeBytes >= 0 && sizeBytes <= LIMITS.fileSizeBytes);
    setInvalid(bad);
    if (!bad) add.mutate({ name, sizeBytes });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setInvalid(false);
        add.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden />
          {t("add")}
        </Button>
      </DialogTrigger>
      <DialogContent title={t("add")} description={t("addDescription")} closeLabel={t("close")}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t("name")}
            <Input name="name" autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t("size")}
            <Input name="size" type="number" min={0} />
          </label>
          {(invalid || add.isError) && (
            <p role="alert" className="text-sm text-destructive">
              {t(invalid ? "invalid" : "saveError")}
            </p>
          )}
          <Button type="submit" disabled={add.isPending}>
            {t("save")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DriveView() {
  const { api, t, locale } = useRemote();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api.get<ItemList<DriveFile>>(PATH, signal),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`${PATH}/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
  const size = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <AddFile />
      </header>
      {remove.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("deleteError")}
        </p>
      )}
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
      ) : query.data.items.length === 0 ? (
        <StatePanel kind="empty" title={t("empty")} />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {query.data.items.map((file) => (
            <li key={file.id} className="flex items-center gap-3 py-2">
              <File aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {size.format(file.sizeBytes / 1024)} KB
              </span>
              <Button
                variant="destructive"
                size="icon"
                aria-label={t("delete", { name: file.name })}
                disabled={remove.isPending}
                onClick={() => remove.mutate(file.id)}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
