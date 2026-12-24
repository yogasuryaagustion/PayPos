"use client";

import type { ComponentProps, MouseEvent } from "react";
import { Button } from "./button";

type ConfirmButtonProps = ComponentProps<typeof Button> & {
  /** Shown in the browser confirm dialog before the form submits. */
  confirm?: string;
};

export function ConfirmButton({
  confirm,
  onClick,
  ...props
}: ConfirmButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (confirm && !window.confirm(confirm)) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return <Button {...props} onClick={handleClick} />;
}
