import { Link } from "@tanstack/react-router";
import { CheckCheck, RotateCcw, X } from "lucide-react";
import type { UiChatMsg } from "../../types";
import { useUser } from "../../hooks";
import { formatChatFullDate, formatChatTime, getFromCdn } from "../../utils";

type Props = {
  message: UiChatMsg;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isGroupChat?: boolean;
  isSeen?: boolean;
  onRetry?: (msg: UiChatMsg) => void;
  onDismiss?: (tempId: string) => void;
};

export default function Message({
  message,
  isFirstInGroup,
  isLastInGroup,
  isGroupChat = false,
  isSeen = false,
  onRetry,
  onDismiss,
}: Props) {
  const user = useUser();
  if (!user) return null;

  const isSender = message.senderId === user.id;
  const senderName =
    `${message.senderFirstName ?? ""} ${message.senderLastName ?? ""}`.trim() || "Unknown";
  const avatarSrc = getFromCdn(message.senderAvatar);
  const fullDate = formatChatFullDate(message.createdAt);
  const timeLabel = formatChatTime(message.createdAt);

  const statusClass =
    message.clientStatus === "sending"
      ? "chat-msg--sending"
      : message.clientStatus === "failed"
        ? "chat-msg--failed"
        : "";

  const groupClass = [
    !isFirstInGroup ? "chat-msg--cont" : "",
    !isLastInGroup ? "chat-msg--mid" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (isSender) {
    return (
      <div className={`chat-msg chat-msg--mine ${groupClass} ${statusClass}`.trim()}>
        <div className="chat-msg__stack">
          <span className="chat-msg__bubble" title={fullDate}>
            {message.text}
          </span>
          {(isLastInGroup || message.clientStatus === "sending" || message.clientStatus === "failed" || isSeen) && (
            <div className="chat-msg__meta">
              {message.clientStatus === "sending" && (
                <span className="chat-msg__time">Sending...</span>
              )}
              {message.clientStatus === "failed" && (
                <span className="chat-msg__actions">
                  <span className="chat-msg__error">Failed</span>
                  {onRetry && (
                    <button
                      type="button"
                      className="chat-msg__action-btn"
                      onClick={() => onRetry(message)}
                      aria-label="Retry sending message"
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                      Retry
                    </button>
                  )}
                  {onDismiss && message.tempId && (
                    <button
                      type="button"
                      className="chat-msg__action-btn chat-msg__action-btn--muted"
                      onClick={() => onDismiss(message.tempId!)}
                      aria-label="Dismiss failed message"
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  )}
                </span>
              )}
              {!message.clientStatus && (
                <>
                  <span className="chat-msg__time" title={fullDate}>
                    {timeLabel}
                  </span>
                  {isSeen && (
                    <span className="chat-msg__seen" aria-label="Seen">
                      <CheckCheck size={12} aria-hidden="true" />
                      Seen
                    </span>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`chat-msg ${groupClass}`.trim()}>
      {isLastInGroup ? (
        message.senderId ? (
          <Link
            to="/user/$id"
            params={{ id: message.senderId }}
            search={{ tab: "Posts" }}
            className="shrink-0"
            aria-label={senderName}
          >
            <img className="avatar avatar--xs" src={avatarSrc} alt={senderName} loading="lazy" />
          </Link>
        ) : (
          <img className="avatar avatar--xs shrink-0" src={avatarSrc} alt={senderName} loading="lazy" />
        )
      ) : (
        <span className="chat-msg__avatar-spacer" aria-hidden="true" />
      )}
      <div className="chat-msg__stack">
        {isFirstInGroup && isGroupChat && <span className="chat-msg__sender">{senderName}</span>}
        <span className="chat-msg__bubble" title={fullDate}>
          {message.text}
        </span>
        {isLastInGroup && (
          <span className="chat-msg__time" title={fullDate}>
            {timeLabel}
          </span>
        )}
      </div>
    </div>
  );
}
