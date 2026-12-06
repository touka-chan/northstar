"use client";

import { useSession } from "@/components/session-provider";

export function Greeting() {
  const { persona } = useSession();
  const firstName = persona.name.split(" ")[0];
  return (
    <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Welcome back, {firstName}</h1>
  );
}
