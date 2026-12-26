'use client';

/** A time in the reader's own time zone. */
export const When = ({ at }: { at: string }) => (
  <time dateTime={at} suppressHydrationWarning>{new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
);
