import Link from "next/link";
import { logoutAction } from "@/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { appName } from "@/lib/config";

export async function SiteHeader() {
  const user = await getCurrentUser();
  return (
    <header className="border-t-[3px] border-b border-t-brand-600 border-b-zinc-200 bg-white">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="font-heading truncate text-lg font-semibold text-zinc-900">
          {appName()}
        </Link>
        {user ? (
          <nav className="ml-auto flex items-center gap-1 text-sm">
            {user.role === "admin" ? (
              <Link href="/admin" className="rounded-md px-2.5 py-1.5 text-zinc-700 hover:bg-zinc-100">
                Administrace
              </Link>
            ) : null}
            <Link
              href="/profile"
              className="hidden max-w-[14rem] truncate rounded-md px-2.5 py-1.5 text-zinc-500 hover:bg-zinc-100 sm:block"
              title={user.email}
            >
              {user.name || user.email}
            </Link>
            <form action={logoutAction}>
              <button type="submit" className="rounded-md px-2.5 py-1.5 text-zinc-700 hover:bg-zinc-100">
                Odhlásit
              </button>
            </form>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
