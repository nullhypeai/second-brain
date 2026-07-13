import { login } from "./actions";
import { BrainMark } from "@/components/brain-mark";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center px-4">
      <BrainMark size={44} />
      <h1 className="mt-3 text-lg font-semibold">Second Brain</h1>
      <form action={login} className="mt-6 flex w-full flex-col gap-3">
        <input type="hidden" name="next" value={next ?? "/"} />
        <input
          type="password"
          name="password"
          autoFocus
          placeholder="Password"
          className="w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm shadow-sm outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900"
        />
        {error && (
          <p className="text-center text-xs text-red-500">
            Wrong password, try again.
          </p>
        )}
        <button
          type="submit"
          className="rounded-xl bg-neutral-900 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-neutral-900"
        >
          Unlock
        </button>
      </form>
    </div>
  );
}
