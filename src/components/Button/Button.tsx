
import styles from "./Button.module.css";

import type { MouseEventHandler, ReactNode } from "react";

interface ButtonProps {
  children?: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  type?: "button" | "submit" | "reset";
}

const Button = ({
  children = "Click",
  onClick,
  className,
  disabled = false,
  ariaLabel,
  type,
}: ButtonProps) => {
  return (
    <button
      className={`${styles.button} ${className}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={ariaLabel}
      type={type}
    >
      <p>{children}</p>
    </button>
  );
};

export default Button;
