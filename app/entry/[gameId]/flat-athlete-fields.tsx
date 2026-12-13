"use client";

import { useId } from "react";
import type { FieldDescriptor } from "./field-descriptors";

export interface FlatAthleteFieldsProps {
  fields: FieldDescriptor[];
  values: Record<string, string>;
  onChange: (fieldName: string, value: string) => void;
}

const LABEL = "flex flex-col gap-1 text-xs font-semibold text-gray-600";
const INPUT =
  "min-h-11 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-base outline-none focus:border-maroon";

/** One athlete's row of inputs for a flat-field sport shape (invasion, volleyball, diamond, golf, crossCountry, tennis, wrestling). */
export function FlatAthleteFields({
  fields,
  values,
  onChange,
}: FlatAthleteFieldsProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {fields.map((field) => (
        <FieldInput
          key={field.name}
          field={field}
          value={values[field.name] ?? ""}
          onChange={(value) => onChange(field.name, value)}
        />
      ))}
    </div>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FieldDescriptor;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();

  if (field.kind === "select") {
    return (
      <label htmlFor={id} className={LABEL}>
        {field.label}
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        >
          <option value="">Select...</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.kind === "text") {
    return (
      <label htmlFor={id} className={LABEL}>
        {field.label}
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
      </label>
    );
  }

  return (
    <label htmlFor={id} className={LABEL}>
      {field.label}
      <input
        id={id}
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
    </label>
  );
}
