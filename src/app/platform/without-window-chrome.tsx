import type { ReactNode } from "react";

export function DesktopWindowFrame({
  children,
}: {
  children: ReactNode;
  hasNavigation: boolean;
}) {
  return (
    <div className="app-shell" data-material-shell="">
      {children}
    </div>
  );
}
