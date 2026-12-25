"use client";

import { useId } from "react";
import type { StatShape } from "@/config/school.config";

export interface EventEntry {
  eventName: string;
  resultType: "time" | "distance";
  resultValue: string;
  place: string;
}

export function emptyEvent(): EventEntry {
  return { eventName: "", resultType: "time", resultValue: "", place: "" };
}

export interface EventFieldsProps {
  shape: "trackAndField"; // swimming/diving removed 2026-12-12 (legal audit T2.10)
  events: EventEntry[];
  onChange: (events: EventEntry[]) => void;
}

const LABEL = "flex flex-col gap-1 text-xs font-semibold text-gray-600";
const INPUT =
  "min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-base outline-none focus:border-maroon";

/** Repeating per-athlete event rows for trackAndField — an athlete can compete in multiple events in one meet. */
export function EventFields({ shape, events, onChange }: EventFieldsProps) {
  const updateEvent = (index: number, patch: Partial<EventEntry>) => {
    onChange(
      events.map((event, i) => (i === index ? { ...event, ...patch } : event)),
    );
  };
  const removeEvent = (index: number) => {
    onChange(events.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      {events.map((event, index) => (
        <EventRow
          key={index}
          shape={shape}
          event={event}
          onChange={(patch) => updateEvent(index, patch)}
          onRemove={() => removeEvent(index)}
        />
      ))}
      <button
        type="button"
        onClick={() => onChange([...events, emptyEvent()])}
        className="min-h-11 rounded-lg border border-gray-200 bg-white px-4 text-xs font-semibold text-navy uppercase hover:bg-gray-50"
      >
        + Add event
      </button>
    </div>
  );
}

function EventRow({
  shape,
  event,
  onChange,
  onRemove,
}: {
  shape: StatShape;
  event: EventEntry;
  onChange: (patch: Partial<EventEntry>) => void;
  onRemove: () => void;
}) {
  const nameId = useId();
  const valueId = useId();
  const placeId = useId();

  return (
    <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted p-3 sm:grid-cols-4">
      <label htmlFor={nameId} className={`${LABEL} sm:col-span-2`}>
        Event
        <input
          id={nameId}
          type="text"
          placeholder="e.g. 100m, Long Jump"
          value={event.eventName}
          onChange={(e) => onChange({ eventName: e.target.value })}
          className={INPUT}
        />
      </label>
      {shape === "trackAndField" && (
        <label className={LABEL}>
          Type
          <select
            value={event.resultType}
            onChange={(e) =>
              onChange({ resultType: e.target.value as "time" | "distance" })
            }
            className={INPUT}
          >
            <option value="time">Time</option>
            <option value="distance">Distance</option>
          </select>
        </label>
      )}
      <label htmlFor={valueId} className={LABEL}>
        {event.resultType === "time" ? "Time (seconds)" : "Distance"}
        <input
          id={valueId}
          type="number"
          value={event.resultValue}
          onChange={(e) => onChange({ resultValue: e.target.value })}
          className={INPUT}
        />
      </label>
      <label htmlFor={placeId} className={LABEL}>
        Place
        <input
          id={placeId}
          type="number"
          value={event.place}
          onChange={(e) => onChange({ place: e.target.value })}
          className={INPUT}
        />
      </label>
      <button
        type="button"
        onClick={onRemove}
        className="min-h-11 self-end rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-maroon uppercase hover:bg-gray-50"
      >
        Remove
      </button>
    </div>
  );
}
