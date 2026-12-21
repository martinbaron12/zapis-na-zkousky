import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-2xl font-bold">Stránka nenalezena</h1>
      <Link href="/" className="mt-6 inline-block text-sm text-zinc-500 hover:text-zinc-900">← Domů</Link>
    </div>
  );
}
