import { Link } from "react-router";

import { AuthLayout } from "../components/layout/AuthLayout";
import { LoginForm } from "../features/auth/LoginForm";

export function LoginPage() {
  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to listen together."
      footer={
        <>
          New to TogetherTune?{" "}
          <Link to="/register" className="font-medium text-violet-400 hover:text-violet-300">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthLayout>
  );
}
