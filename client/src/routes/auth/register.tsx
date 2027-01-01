import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Mail, User } from "lucide-react";
import type { z } from "zod";
import { api, ApiError } from "../../api";
import { currentUserSchema, registerSchema } from "../../types";
import { useToast } from "../../hooks";

export const Route = createFileRoute("/auth/register")({
  component: Register,
});

function Register() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    mode: "onTouched",
  });

  const submit = handleSubmit(async (data) => {
    setServerError(null);
    try {
      const response = await api.post("auth/register", {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: data.password,
      });
      const user = currentUserSchema.parse(response);
      queryClient.setQueryData(["currentUser"], user);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "currentUser" });
      toast.success("Account created", { description: "Welcome to Twilight!" });
      await navigate({ to: "/", search: { posts: "hot", time: "all" } });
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
            <h1 className="text-2xl font-bold">Create account</h1>
            <p className="text-sm muted">Join the network in seconds.</p>
          </div>

          <div className="auth-row">
            <div className="form-field">
              <label className="form-label" htmlFor="firstName">
                First Name
              </label>
              <div className="input-wrap">
                <User className="input-icon" aria-hidden="true" />
                <input
                  id="firstName"
                  type="text"
                  autoComplete="given-name"
                  placeholder="First name"
                  aria-invalid={!!errors.firstName}
                  className={errors.firstName ? "input-error" : ""}
                  {...register("firstName")}
                />
              </div>
              {errors.firstName && (
                <p className="form-error" role="alert">
                  {errors.firstName.message}
                </p>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="lastName">
                Last Name
              </label>
              <div className="input-wrap">
                <User className="input-icon" aria-hidden="true" />
                <input
                  id="lastName"
                  type="text"
                  autoComplete="family-name"
                  placeholder="Last name"
                  aria-invalid={!!errors.lastName}
                  className={errors.lastName ? "input-error" : ""}
                  {...register("lastName")}
                />
              </div>
              {errors.lastName && (
                <p className="form-error" role="alert">
                  {errors.lastName.message}
                </p>
              )}
            </div>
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
                autoComplete="new-password"
                placeholder="At least 8 characters"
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

          <div className="form-field">
            <label className="form-label" htmlFor="confirmPassword">
              Confirm Password
            </label>
            <div className="input-wrap">
              <Lock className="input-icon" aria-hidden="true" />
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat password"
                aria-invalid={!!errors.confirmPassword}
                className={errors.confirmPassword ? "input-error" : ""}
                {...register("confirmPassword")}
              />
            </div>
            {errors.confirmPassword && (
              <p className="form-error" role="alert">
                {errors.confirmPassword.message}
              </p>
            )}
          </div>

          {serverError && (
            <p className="form-alert" role="alert">
              {serverError}
            </p>
          )}

          <button type="submit" disabled={isSubmitting} className="btn btn--primary w-full mt-2">
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>

          <p className="text-sm muted cluster cluster--center cluster--xs">
            Already have an account?
            <Link to="/auth/login" search={{ redirect: "/" }} className="link-inline">
              Sign in
            </Link>
          </p>
        </form>

        <div className="auth-aside" aria-hidden="true">
          <div className="twilight-horizon__line" />
          <div className="mascot-frame">
            <img src="/twilight.png" alt="" className="mascot-frame__img mascot-frame__img--lg" />
          </div>
          <p className="twilight-horizon__caption">Built for late-night focus.</p>
          <p className="twilight-horizon__sub">Fast, minimal, distraction-free.</p>
        </div>
      </div>
    </div>
  );
}
