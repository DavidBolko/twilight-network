import { Link, useRouter } from "@tanstack/react-router";
import { ApiError } from "../api";

type Props = {
  error?: unknown;
  reset?: () => void;
  compact?: boolean;
};

type FriendlyError = {
  title: string;
  description: string;
  showSignIn: boolean;
};

function getFriendlyError(error: unknown): FriendlyError {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return {
        title: "Sign in required",
        description: "Your session expired or you need to sign in to view this content.",
        showSignIn: true,
      };
    }
    if (error.status === 403) {
      return {
        title: "Access denied",
        description: error.message || "You don't have permission to view this page.",
        showSignIn: false,
      };
    }
    if (error.status === 404) {
      return {
        title: "Not found",
        description: "The content you're looking for doesn't exist or was removed.",
        showSignIn: false,
      };
    }
    if (error.status === 429) {
      return {
        title: "Slow down a bit",
        description: "Too many requests were sent. Please wait a moment and try again.",
        showSignIn: false,
      };
    }
    if (error.status >= 500) {
      return {
        title: "Server is having trouble",
        description: "We couldn't complete your request right now. Please try again shortly.",
        showSignIn: false,
      };
    }
    return {
      title: "Couldn't load this page",
      description: error.message || "Something went wrong while loading this content.",
      showSignIn: false,
    };
  }

  if (
    error instanceof TypeError &&
    /fetch|network|load/i.test(error.message)
  ) {
    return {
      title: "Connection lost",
      description: "Unable to reach the server. Check your internet connection and try again.",
      showSignIn: false,
    };
  }

  if (error instanceof Error && error.message.trim()) {
    return {
      title: "Something went wrong",
      description: error.message.trim(),
      showSignIn: false,
    };
  }

  return {
    title: "Something went wrong",
    description: "We ran into an unexpected problem. Please try again.",
    showSignIn: false,
  };
}

export default function ErrorComponent({ error, reset, compact = false }: Props) {
  const router = useRouter();
  const { title, description, showSignIn } = getFriendlyError(error);

  const handleRetry = () => {
    if (reset) {
      reset();
    } else {
      void router.invalidate();
    }
  };

  return (
    <div className={`center-box ${compact ? "py-8" : "pt-64"}`}>
      <div className="mascot-frame" aria-hidden="true">
        <img src="/sad.png" alt="" className="mascot-frame__img" />
      </div>

      <h2 className="text-xl font-bold">{title}</h2>
      <p className="state-box__text">{description}</p>

      <div className="cluster cluster--center">
        {showSignIn && (
          <Link to="/auth/login" search={{ redirect: "/" }} className="btn btn--primary">
            Sign In
          </Link>
        )}
        <button
          type="button"
          onClick={handleRetry}
          className={showSignIn ? "btn btn--ghost" : "btn btn--primary"}
        >
          Try again
        </button>
        {!compact && (
          <Link to="/" search={{ posts: "hot", time: "all" }} className="btn btn--ghost">
            Back to Home
          </Link>
        )}
      </div>
    </div>
  );
}

export function NotFoundComponent() {
  return (
    <div className="center-box pt-64">
      <div className="mascot-frame" aria-hidden="true">
        <img src="/sad.png" alt="" className="mascot-frame__img" />
      </div>

      <h2 className="text-xl font-bold">Page not found</h2>
      <p className="state-box__text">
        The page you&apos;re looking for doesn&apos;t exist or may have been moved.
      </p>

      <Link to="/" search={{ posts: "hot", time: "all" }} className="btn btn--primary">
        Back to Home
      </Link>
    </div>
  );
}
