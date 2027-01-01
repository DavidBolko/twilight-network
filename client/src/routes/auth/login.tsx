import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Mail } from "lucide-react";
import type { z } from "zod";
import { api, ApiError } from "../../api";
import { currentUserSchema, getDisplayName, loginSchema } from "../../types";
import { useToast } from "../../hooks";

function sanitizeRedirect(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  return trimmed;
}

export const Route = createFileRoute("/auth/login")({
  validateSearch: (search) => ({
    redirect: sanitizeRedirect(search.redirect),
  }),
  component: Login,
});

function Login() {
  const { redirect } = Route.useSearch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
  });

  const submit = handleSubmit(async (data) => {
    setServerError(null);
    try {
      const response = await api.post("auth/login", data);
      const user = currentUserSchema.parse(response);
      queryClient.setQueryData(["currentUser"], user);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "currentUser" });
      toast.success("Welcome back", { description: getDisplayName(user) });
      await navigate({ to: redirect });
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : "Unexpected error occurred.");
    }
  });

  return (
    <div className="auth-page">
      <Link to="/" search={{ posts: "hot", time: "all" }} className="brand-mark auth-brand">
        TWILIGHT
      </Link>

      <div className="card auth-card">
        <form onSubmit={submit} className="auth-form" noValidate>
          <div className="stack stack--xs">
            <h1 className="text-2xl font-bold">Welcome back</h1>
            <p className="text-sm muted">Sign in to continue to your feed.</p>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="email">
              Email
            </label>
            <div className="input-wrap">
              <Mail className="input-icon" aria-hidden="true" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                aria-invalid={!!errors.email}
                className={errors.email ? "input-error" : ""}
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="form-error" role="alert">
                {errors.email.message}
              </p>
            )}
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="password">
              Password
            </label>
            <div className="input-wrap">
              <Lock className="input-icon" aria-hidden="true" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                aria-invalid={!!errors.password}
                className={errors.password ? "input-error" : ""}
                {...register("password")}
              />
            </div>
            {errors.password && (
              <p className="form-error" role="alert">
                {errors.password.message}
              </p>
            )}
          </div>

          {serverError && (
            <p className="form-alert" role="alert">
              {serverError}
            </p>
          )}

          <button type="submit" disabled={isSubmitting} className="btn btn--primary w-full mt-2">
            {isSubmitting ? "Signing in..." : "Sign In"}
          </button>

          <p className="text-sm muted cluster cluster--center cluster--xs">
            New to Twilight?
            <Link to="/auth/register" className="link-inline">
              Create account
            </Link>
          </p>
        </form>

        <div className="auth-aside" aria-hidden="true">
          <div className="twilight-horizon__line" />
          <div className="mascot-frame">
            <img src="/twilight.png" alt="" className="mascot-frame__img mascot-frame__img--lg" />
          </div>
          <p className="twilight-horizon__caption">Quiet conversations after dusk.</p>
          <p className="twilight-horizon__sub">No noise. No algorithmic clutter.</p>
        </div>
      </div>
    </div>
  );
}
