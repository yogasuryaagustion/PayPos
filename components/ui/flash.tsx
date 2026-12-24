import { CircleAlert, CircleCheck } from "lucide-react";

export function Flash({
  ok,
  error,
}: {
  ok?: string | null;
  error?: string | null;
}) {
  return (
    <>
      {ok ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl bg-ios-green/15 px-4 py-3.5 text-[14px] font-medium text-[#1f8f3f]"
        >
          <CircleCheck className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span>{ok}</span>
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-ios-red/10 px-4 py-3.5 text-[14px] font-medium text-ios-red"
        >
          <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
    </>
  );
}

export function InlineAlert({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mb-4 flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
    >
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function InlineSuccess({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2 rounded-xl bg-ios-green/15 px-3.5 py-3 text-[13px] font-medium text-[#1f8f3f]"
    >
      <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
