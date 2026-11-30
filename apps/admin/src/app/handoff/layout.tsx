import type { Metadata } from "next";

// Reached only from the DIP iOS app; it carries the portal's name and is never indexed (robots come from the root layout).
export const metadata: Metadata = { title: { absolute: "DIP Admin" } };

export default function HandoffLayout({ children }: { children: React.ReactNode }) {
  return children;
}
