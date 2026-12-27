import { useRemote } from "@workspace/sdk/react";
import { Button, cn } from "@workspace/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** A small module without an API. It proves that a new module needs no Shell build. */
export function CalendarView() {
  const { t, locale } = useRemote();
  const [week, setWeek] = useState(0);
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const mondayFirst = (today.getDay() + 6) % 7;
    return new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - mondayFirst + week * 7 + index,
    );
  });
  const format = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">{t("title")}</h1>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("previous")}
          onClick={() => setWeek(week - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button variant="outline" onClick={() => setWeek(0)}>
          {t("today")}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("next")}
          onClick={() => setWeek(week + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <ol className="flex flex-col divide-y divide-border">
        {days.map((day) => (
          <li
            key={day.toDateString()}
            aria-current={sameDay(day, today) ? "date" : undefined}
            className={cn("py-3", sameDay(day, today) && "font-medium text-primary")}
          >
            {format.format(day)}
          </li>
        ))}
      </ol>
    </section>
  );
}
