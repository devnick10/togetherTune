import { displayNameSchema, emailSchema, passwordSchema } from "@togethertune/shared";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { getAuthErrorMessage } from "./authErrors";
import { useAuth } from "./useAuth";

type FieldErrors = {
  displayName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
};

export function RegisterForm() {
  const { signUp } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedDisplayName = displayName.trim();
    const emailResult = emailSchema.safeParse(email);
    const passwordResult = passwordSchema.safeParse(password);
    const displayNameResult = trimmedDisplayName
      ? displayNameSchema.safeParse(trimmedDisplayName)
      : null;

    const nextErrors: FieldErrors = {};
    if (displayNameResult && !displayNameResult.success) {
      nextErrors.displayName =
        displayNameResult.error.issues[0]?.message ?? "Enter a valid display name.";
    }
    if (!emailResult.success) {
      nextErrors.email = emailResult.error.issues[0]?.message ?? "Enter a valid email address.";
    }
    if (!passwordResult.success) {
      nextErrors.password = passwordResult.error.issues[0]?.message ?? "Enter a valid password.";
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setFieldErrors(nextErrors);
    setFormError(null);
    setNotice(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    if (!emailResult.success || !passwordResult.success) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await signUp({
        email: emailResult.data,
        password: passwordResult.data,
        displayName: trimmedDisplayName || undefined,
      });

      if (result.needsEmailConfirmation) {
        setNotice("Check your inbox to confirm your email address, then sign in.");
        return;
      }

      navigate("/", { replace: true });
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

      {notice ? (
        <p
          role="status"
          className="rounded-md border border-violet-900/60 bg-violet-950/40 px-3 py-2 text-sm text-violet-100"
        >
          {notice}
        </p>
      ) : null}

      <TextField
        id="register-display-name"
        label="Display name"
        type="text"
        autoComplete="nickname"
        value={displayName}
        onValueChange={setDisplayName}
        error={fieldErrors.displayName}
        hint="Optional. This is how others will see you."
      />

      <TextField
        id="register-email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onValueChange={setEmail}
        error={fieldErrors.email}
        required
      />

      <TextField
        id="register-password"
        label="Password"
        type="password"
        autoComplete="new-password"
        value={password}
        onValueChange={setPassword}
        error={fieldErrors.password}
        hint="At least 8 characters."
        required
      />

      <TextField
        id="register-confirm-password"
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        value={confirmPassword}
        onValueChange={setConfirmPassword}
        error={fieldErrors.confirmPassword}
        required
      />

      <Button type="submit" isLoading={isSubmitting} className="mt-1 w-full">
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
