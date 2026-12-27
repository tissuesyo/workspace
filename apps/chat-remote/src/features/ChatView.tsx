import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LIMITS, type ItemList, type Message } from "@workspace/contracts";
import { isApiError } from "@workspace/sdk";
import { useRemote } from "@workspace/sdk/react";
import { Button, Input, StatePanel } from "@workspace/ui";
import { Send } from "lucide-react";
import { useState, type SubmitEvent } from "react";

const KEY = ["chat", "messages"];
const PATH = "/api/chat/messages";

export function ChatView() {
  const { api, t, locale } = useRemote();
  const client = useQueryClient();
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const query = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api.get<ItemList<Message>>(PATH, signal),
  });
  const send = useMutation({
    mutationFn: (body: { text: string }) => api.post<Message>(PATH, body),
    onSuccess: () => {
      setText("");
      return client.invalidateQueries({ queryKey: KEY });
    },
  });

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    const bad = value.length < 1 || value.length > LIMITS.messageText;
    setInvalid(bad);
    if (!bad) send.mutate({ text: value });
  };
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>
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
          {query.data.items.map((message) => (
            <li key={message.id} className="py-3">
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="font-medium">{message.authorDisplayName}</span>
                <time className="text-muted-foreground" dateTime={message.createdAt}>
                  {time.format(new Date(message.createdAt))}
                </time>
              </p>
              <p className="mt-1 break-words whitespace-pre-wrap">{message.text}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <div className="flex gap-2">
          <Input
            aria-label={t("messageLabel")}
            aria-invalid={invalid}
            placeholder={t("placeholder")}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" disabled={send.isPending}>
            <Send aria-hidden />
            {t("send")}
          </Button>
        </div>
        {invalid && (
          <p role="alert" className="text-sm text-destructive">
            {t("invalid")}
          </p>
        )}
        {send.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t("sendError")}
          </p>
        )}
      </form>
    </section>
  );
}
