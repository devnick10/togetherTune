import { emailSchema, passwordSchema } from "@togethertune/shared";
import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";

import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { getAuthErrorMessage } from "./authErrors";
import { useAuth } from "./useAuth";

type FieldErrors = {
  email?: string;
  password?: string;
};

function getRedirectTarget(state: unknown): string {
  if (state && typeof state === "object" && "from" in state) {
    const from = (state as { from?: { pathname?: unknown } }).from;
    if (
      from &&
      typeof from.pathname === "string" &&
      from.pathname !== "/login" &&
      from.pathname !== "/register"
    ) {
      return from.pathname;
    }
  }
  return "/";
}

export function LoginForm() {
  const { signInWithPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const emailResult = emailSchema.safeParse(email);
    const passwordResult = passwordSchema.safeParse(password);

    const nextErrors: FieldErrors = {};
    if (!emailResult.success) {
      nextErrors.email = emailResult.error.issues[0]?.message ?? "Enter a valid email address.";
    }
    if (!passwordResult.success) {
      nextErrors.password = passwordResult.error.issues[0]?.message ?? "Enter a valid password.";
    }

    setFieldErrors(nextErrors);
    setFormError(null);

    if (!emailResult.success || !passwordResult.success) {
      return;
    }

    setIsSubmitting(true);
    try {
      await signInWithPassword(emailResult.data, passwordResult.data);
      navigate(getRedirectTarget(location.state), { replace: true });
    } catch (error) {
      setFormError(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {formError}
        </p>
      ) : null}

      <TextField
        id="login-email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onValueChange={setEmail}
        error={fieldErrors.email}
        required
      />

      <TextField
        id="login-password"
        label="Password"
        type="password"
        autoComplete="current-password"
        value={password}
        onValueChange={setPassword}
        error={fieldErrors.password}
        required
      />

      <Button type="submit" isLoading={isSubmitting} className="mt-1 w-full">
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
