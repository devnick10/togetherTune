import type { Session, User } from "@supabase/supabase-js";
import { createContext } from "react";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export type SignUpInput = {
  email: string;
  password: string;
  displayName?: string;
};

export type SignUpResult = {
  needsEmailConfirmation: boolean;
};

export type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  session: Session | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
