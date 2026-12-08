import type { ComponentProps, ReactNode } from "react";
import { PageTitle } from "@/components/ui/PageTitle";

export function WorkspacePage({
  children,
  className = "",
  ...heading
}: ComponentProps<typeof PageTitle> & { className?: string; children: ReactNode }) {
  return (
    <section className={`menu-page workspace-page ${className}`}>
      <PageTitle {...heading} />
      <div className="workspace-body">{children}</div>
    </section>
  );
}
