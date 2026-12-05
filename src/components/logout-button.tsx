"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { logout } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { forgetPushHere } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";

function Submit({ leaving }: { leaving: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="secondary" block disabled={pending || leaving}>
      {pending || leaving ? "Logging out…" : "Log out"}
    </Button>
  );
}

export function LogoutButton() {
  const cleaned = useRef(false);
  const [leaving, setLeaving] = useState(false);

  // Step 15b: first stop push alerts on this phone (at most 3 s), then submit again for real.
  // The form keeps the logout Server Action itself, so it also works without JavaScript.
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (cleaned.current) return;
    e.preventDefault();
    const form = e.currentTarget;
    setLeaving(true);
    void forgetPushHere(createClient()).finally(() => {
      cleaned.current = true;
      setLeaving(false);
      form.requestSubmit();
    });
  }

  return (
    <form action={logout} onSubmit={onSubmit}>
      <Submit leaving={leaving} />
    </form>
  );
}
