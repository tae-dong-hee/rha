import { ThemeSwitch } from "./ThemeSwitch";

function AppFooter({ className = "app-footer" }: { className?: string }) {
  return (
    <footer className={className}>
      <span>R.HA Pilates Center</span>
      <ThemeSwitch />
    </footer>
  );
}

export { AppFooter };
