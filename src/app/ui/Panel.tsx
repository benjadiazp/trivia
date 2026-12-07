import { HTMLAttributes } from "react";

// White rounded card with a soft sticker-like edge.
export default function Panel({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`card ${className}`} {...rest} />;
}
