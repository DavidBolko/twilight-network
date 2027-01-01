import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, Lock, Save, Trash2 } from "lucide-react";
import { api, ApiError } from "../../api";
import { useToast, useUser } from "../../hooks";
import Modal from "../../components/Modal";
import {
  ALLOWED_IMAGE_TYPES,
  currentUserSchema,
  MAX_IMAGE_SIZE_BYTES,
  type CurrentUser,
} from "../../types";
import { getFromCdn } from "../../utils";

export const Route = createFileRoute("/_main/settings")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
    const currentUser = await queryClient
      .ensureQueryData<CurrentUser | null>({
        queryKey: ["currentUser"],
        queryFn: () => api.get<CurrentUser>("users/me").catch(() => null),
      })
      .catch(() => null);

    if (!currentUser) {
      throw redirect({
        to: "/auth/login",
        search: { redirect: location.href },
      });
    }
  },
  component: SettingsPage,
});

function SettingsPage() {
  const user = useUser();

  if (!user) {
    return (
      <div className="feed-column">
        <div className="card center-box py-8">
          <p className="muted">Sign in to manage your settings.</p>
          <Link to="/auth/login" search={{ redirect: "/settings" }} className="btn btn--primary">
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return <SettingsForm key={user.id} user={user} />;
}

function SettingsForm({ user }: { user: CurrentUser }) {
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [about, setAbout] = useState(user.about ?? "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const handleAvatarChange = (e: ChangeEvent<HTMLInputElement>) => {
    setProfileError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setProfileError("Only JPEG, PNG, WebP, and GIF images are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setProfileError("Maximum image size is 8 MB.");
      e.target.value = "";
      return;
    }

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const url = URL.createObjectURL(file);
    previewRef.current = url;
    setAvatarFile(file);
    setAvatarPreview(url);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);

    const fn = firstName.trim();
    const ln = lastName.trim();
    if (!fn || !ln) {
      setProfileError("First name and last name are required.");
      return;
    }

    setSavingProfile(true);
    try {
      const fd = new FormData();
      fd.append("firstName", fn);
      fd.append("lastName", ln);
      fd.append("about", about.trim());
      if (avatarFile) fd.append("avatar", avatarFile);

      const response = await api.put("users/me", fd);
      const updated = currentUserSchema.parse(response);
      queryClient.setQueryData(["currentUser"], updated);
      await queryClient.invalidateQueries({ queryKey: ["user", user.id] });

      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
      setAvatarFile(null);
      setAvatarPreview(null);
      toast.success("Profile updated");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to update profile.";
      setProfileError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      await api.put("users/me/password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to update password.";
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError("Please enter your password to confirm.");
      return;
    }

    setDeletingAccount(true);
    try {
      await api.post("users/me/delete", { password: deletePassword });
      setDeleteOpen(false);
      queryClient.setQueryData(["currentUser"], null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "currentUser" });
      toast.info("Account deleted");
      await navigate({ to: "/", search: { posts: "hot", time: "all" } });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to delete account.";
      setDeleteError(msg);
      toast.error(msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="feed-column">
      <header className="page-header">
        <div className="stack stack--0">
          <h1 className="page-header__title">Settings</h1>
          <p className="page-header__sub">Manage your profile, password, and account.</p>
        </div>
      </header>

      <section className="card settings-card">
        <div className="stack stack--xs">
          <h2 className="text-lg font-bold">Profile</h2>
          <p className="text-xs muted">Update your display name, bio, and avatar.</p>
        </div>

        <form onSubmit={handleSaveProfile} className="stack stack--lg" noValidate>
          <div className="cluster cluster--lg">
            <label className="upload-avatar" aria-label="Change avatar">
              <img
                src={avatarPreview ?? getFromCdn(user.avatar)}
                alt="Avatar preview"
              />
              <span className="settings-avatar__hint" aria-hidden="true">
                <Camera size={14} />
              </span>
              <input
                type="file"
                accept={ALLOWED_IMAGE_TYPES.join(",")}
                onChange={handleAvatarChange}
                className="sr-only"
              />
            </label>
            <div className="stack stack--0">
              <p className="text-sm font-semibold">Profile photo</p>
              <p className="text-xs muted">JPEG, PNG, WebP or GIF up to 8 MB.</p>
            </div>
          </div>

          <div className="auth-row">
            <div className="form-field">
              <label className="form-label" htmlFor="settings-firstName">
                First Name
              </label>
              <input
                id="settings-firstName"
                type="text"
                maxLength={100}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="settings-lastName">
                Last Name
              </label>
              <input
                id="settings-lastName"
                type="text"
                maxLength={100}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="settings-about">
              Bio
            </label>
            <textarea
              id="settings-about"
              rows={3}
              maxLength={500}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Tell others a bit about yourself..."
            />
            <span className="text-xs muted">{about.length}/500</span>
          </div>

          {profileError && (
            <p className="form-alert" role="alert">
              {profileError}
            </p>
          )}

          <div className="cluster cluster--end">
            <Link
              to="/user/$id"
              params={{ id: user.id }}
              search={{ tab: "Posts" }}
              className="btn btn--ghost"
            >
              View Profile
            </Link>
            <button type="submit" disabled={savingProfile} className="btn btn--primary">
              {savingProfile ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              Save Changes
            </button>
          </div>
        </form>
      </section>

      <section className="card settings-card">
        <div className="stack stack--xs">
          <h2 className="text-lg font-bold">Security</h2>
          <p className="text-xs muted">Change your account password.</p>
        </div>

        <form onSubmit={handleChangePassword} className="stack stack--md" noValidate>
          <div className="form-field">
            <label className="form-label" htmlFor="settings-current-pw">
              Current Password
            </label>
            <input
              id="settings-current-pw"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>

          <div className="auth-row">
            <div className="form-field">
              <label className="form-label" htmlFor="settings-new-pw">
                New Password
              </label>
              <input
                id="settings-new-pw"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="settings-confirm-pw">
                Confirm New Password
              </label>
              <input
                id="settings-confirm-pw"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          </div>

          {passwordError && (
            <p className="form-alert" role="alert">
              {passwordError}
            </p>
          )}

          <div className="cluster cluster--end">
            <button type="submit" disabled={savingPassword} className="btn btn--primary">
              {savingPassword ? <Loader2 size={15} className="spin" /> : <Lock size={15} />}
              Update Password
            </button>
          </div>
        </form>
      </section>

      <section className="card settings-card danger-zone">
        <div className="stack stack--xs">
          <h2 className="text-lg font-bold">Danger Zone</h2>
          <p className="text-xs muted">
            Deleting your account anonymizes your profile and hides your posts and comments. This cannot be undone.
          </p>
        </div>
        <div>
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => {
              setDeletePassword("");
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 size={15} /> Delete Account
          </button>
        </div>
      </section>

      {deleteOpen && (
        <Modal
          onClose={() => !deletingAccount && setDeleteOpen(false)}
          background={true}
          lightbox={false}
          title="Delete Account"
        >
          <form onSubmit={handleDeleteAccount} className="p-4 stack stack--md" noValidate>
            <h2 className="text-lg font-semibold">Delete your account?</h2>
            <p className="text-sm muted">
              Enter your current password to permanently delete and anonymize your account.
            </p>
            <div className="form-field">
              <label className="form-label" htmlFor="delete-account-pw">
                Password
              </label>
              <input
                id="delete-account-pw"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>
            {deleteError && (
              <p className="form-alert" role="alert">
                {deleteError}
              </p>
            )}
            <div className="cluster cluster--end">
              <button
                type="button"
                className="btn"
                onClick={() => setDeleteOpen(false)}
                disabled={deletingAccount}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--danger" disabled={deletingAccount}>
                {deletingAccount ? "Deleting..." : "Delete Account"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
