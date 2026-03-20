import Link from "next/link";

const links = [
  { href: "/about", label: "Hakkında" },
  { href: "/contact", label: "İletişim" },
  { href: "/privacy", label: "Gizlilik" },
  { href: "/terms", label: "Kullanım Şartları" },
  { href: "/cookies", label: "Çerezler" },
] as const;

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-white/40 bg-white/40 backdrop-blur-md shadow-sm dark:bg-slate-900/50 dark:border-slate-700/40">
      <div className="mx-auto max-w-6xl px-4 py-8">
        {/* Desktop: brand left + links right | Mobile: stacked */}
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          {/* Brand */}
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Pathory
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kişiselleştirilmiş seyahat asistanın.
            </p>
          </div>

          {/* Links */}
          <nav className="flex flex-wrap gap-x-5 gap-y-2">
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="text-sm text-slate-700 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-slate-100 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Copyright */}
        <p className="mt-6 text-sm text-slate-500 dark:text-slate-400 text-center sm:text-left">
          © {new Date().getFullYear()} Pathory. Tüm hakları saklıdır.
        </p>
      </div>
    </footer>
  );
}
