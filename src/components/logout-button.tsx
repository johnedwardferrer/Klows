"use client";

import { useFormStatus } from "react-dom";
import { logout } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" block disabled={pending}>
      {pending ? "Logging out…" : "Log out"}
    </Button>
  );
}

export function LogoutButton() {
  return (
    <form action={logout}>
      <Submit />
    </form>
  );
}
