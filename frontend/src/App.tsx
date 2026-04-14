import { NavLink, Route, Routes } from "react-router-dom";

function Placeholder({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-8 shadow-panel backdrop-blur">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-3 max-w-2xl text-sm text-[var(--muted)]">{description}</p>
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen px-4 py-4 sm:px-6">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-7xl grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
        <aside className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-5 shadow-panel backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-[var(--accent-strong)]">Local transcript lab</p>
              <h1 className="mt-2 text-3xl font-semibold">Scriptly</h1>
            </div>
          </div>

          <nav className="mt-8 flex flex-col gap-2 text-sm">
            <NavLink
              className={({ isActive }) =>
                `rounded-2xl px-4 py-3 transition ${isActive ? "bg-white/10 text-white" : "text-[var(--muted)] hover:bg-white/5 hover:text-white"}`
              }
              to="/"
            >
              Workspace
            </NavLink>
            <NavLink
              className={({ isActive }) =>
                `rounded-2xl px-4 py-3 transition ${isActive ? "bg-white/10 text-white" : "text-[var(--muted)] hover:bg-white/5 hover:text-white"}`
              }
              to="/settings"
            >
              Settings
            </NavLink>
          </nav>
        </aside>

        <main className="space-y-4">
          <Routes>
            <Route
              path="/"
              element={
                <Placeholder
                  title="Workspace"
                  description="Frontend shell is ready. Next steps wire API state, history, queue, transcript view and exports into this layout."
                />
              }
            />
            <Route
              path="/settings"
              element={
                <Placeholder
                  title="Settings"
                  description="Settings route is mounted. API-backed key management and tutorial controls will be added next."
                />
              }
            />
          </Routes>
        </main>
      </div>
    </div>
  );
}
