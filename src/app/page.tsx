import { OpsConsole } from "@/components/OpsConsole";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-mono uppercase tracking-widest text-sky-400">
          Necros Ops • Command Triage
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          Incident & Legacy System Triage
        </h1>
      </header>
      <OpsConsole />
    </div>
  );
}
