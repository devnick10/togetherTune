import { Link } from "react-router";

import { AuthLayout } from "../components/layout/AuthLayout";
import { RegisterForm } from "../features/auth/RegisterForm";

export function RegisterPage() {
  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start a private listening room in seconds."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-violet-400 hover:text-violet-300">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthLayout>
  );
}
