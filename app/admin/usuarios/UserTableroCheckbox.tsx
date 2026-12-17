"use client";

import { useState, useTransition } from "react";
import { setUserTablero } from "./actions";

/** Casilla de un tablero dentro de un cliente: marcada, la persona lo ve. */
export function UserTableroCheckbox({
  userId,
  dashboardId,
  label,
  initialChecked,
}: {
  userId: string;
  dashboardId: number;
  label: string;
  initialChecked: boolean;
}) {
  const [checked, setChecked] = useState(initialChecked);
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        disabled={pending}
        className="h-4 w-4"
        onChange={(e) => {
          const next = e.target.checked;
          setChecked(next);
          startTransition(async () => {
            try {
              await setUserTablero(userId, dashboardId, next);
            } catch (err) {
              setChecked(!next);
              alert(err instanceof Error ? err.message : "No se pudo guardar.");
            }
          });
        }}
      />
      {label}
    </label>
  );
}
