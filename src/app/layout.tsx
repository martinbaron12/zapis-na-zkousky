import type { Metadata, Viewport } from "next";
import { ConfirmHost } from "@/components/confirm-dialog";
import { SiteHeader } from "@/components/site-header";
import { getTheme } from "@/lib/settings";
import { fontVariables } from "./fonts";
import "./globals.css";

const appName = process.env.NEXT_PUBLIC_APP_NAME || "Zápis na zkoušky";

export const metadata: Metadata = {
  title: { default: appName, template: `%s · ${appName}` },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

// Všechny stránky závisí na přihlášeném uživateli a aktuálním čase.
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = await getTheme();
  return (
    <html lang="cs" data-theme={theme} className={`${fontVariables} h-full`}>
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">{children}</main>
        <ConfirmHost />
      </body>
    </html>
  );
}
