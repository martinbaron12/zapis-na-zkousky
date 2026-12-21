"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="py-24 text-center">
      <h1 className="text-2xl font-bold">Něco se pokazilo</h1>
      <button type="button" onClick={reset} className="mt-6 text-sm text-zinc-500 underline hover:text-zinc-900">
        Zkusit znovu
      </button>
    </div>
  );
}
