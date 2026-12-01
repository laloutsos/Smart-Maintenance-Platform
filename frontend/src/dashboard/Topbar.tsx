import { useLayoutEffect, useRef } from "react";

export function Topbar({ title }: { title: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previousTitle = useRef(title);

  useLayoutEffect(() => {
    document.title = `${title} | SmartMaintain`;
    if (previousTitle.current !== title) {
      previousTitle.current = title;
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, [title]);

  return (
    <header className="topbar">
      <div>
        <p className="breadcrumb">Workspace</p>
        <h2 id="dashboard-page-title" ref={heading} tabIndex={-1}>{title}</h2>
      </div>
      <div className="topbar-actions">
        <div className="user-avatar">SM</div>
      </div>
    </header>
  );
}
