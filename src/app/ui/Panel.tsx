import { HTMLAttributes } from "react";

// Frosted glass card on the stage.
export default function Panel({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`glass rounded-3xl ${className}`} {...rest} />;
}
