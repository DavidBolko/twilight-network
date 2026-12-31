import { useChatStore } from "../../appStores";
import { useUser } from "../../hooks";
import { getDisplayName, type Channel } from "../../types";
import { formatChannelTime, getFromCdn } from "../../utils";

type Props = {
  pickChannel: (id: number) => void;
  channel: Channel;
  activeChannelId: number | undefined;
};

export default function ChannelCard({ pickChannel, channel, activeChannelId }: Props) {
  const user = useUser();
  const typingUsers = useChatStore((s) => s.typingByChannel[channel.id]);

  if (user == null) return null;

  const otherParticipant =
    channel.type === "DIRECT"
      ? channel.participants.find((p) => p.userId !== user.id)
      : undefined;

  const channelName =
    channel.type === "DIRECT"
      ? getDisplayName(otherParticipant, "Direct Chat")
      : channel.title ?? "Group Chat";

  const isActive = activeChannelId === channel.id;
  const unreadCount = channel.unreadCount ?? 0;
  const isUnread = unreadCount > 0;
  const isTyping = !!typingUsers && typingUsers.length > 0;

  let preview = "No messages yet";
  if (isTyping) {
    preview = "Typing...";
  } else if (channel.lastMessage) {
    const text = (channel.lastMessage.text ?? "").trim();
    if (channel.lastMessage.senderId === user.id) {
      preview = text ? `You: ${text}` : "You sent a message";
    } else if (channel.type === "GROUP") {
      const sender = channel.participants.find((p) => p.userId === channel.lastMessage?.senderId);
      const senderLabel = sender?.firstName?.trim() || getDisplayName(sender, "");
      preview = senderLabel && text ? `${senderLabel}: ${text}` : text || "New message";
    } else {
      preview = text || "New message";
    }
  }

  return (
    <button
      type="button"
      className={`channel-item ${isActive ? "channel-item--active" : ""} ${isUnread ? "channel-item--unread" : ""}`.trim()}
      onClick={() => pickChannel(channel.id)}
      aria-current={isActive ? "true" : undefined}
    >
      <img
        src={getFromCdn(otherParticipant?.avatar)}
        className="avatar avatar--md"
        alt={channelName}
        loading="lazy"
      />
      <div className="stack stack--0 flex-1 min-w-0">
        <div className="split">
          <p className="text-sm font-semibold truncate">{channelName}</p>
          {channel.lastMessageAt && (
            <span className="chat-msg__time shrink-0">{formatChannelTime(channel.lastMessageAt)}</span>
          )}
        </div>
        <div className="split">
          <p
            className={`text-xs truncate ${isTyping ? "channel-item__typing" : isUnread ? "channel-item__preview--unread" : "muted"}`}
          >
            {preview}
          </p>
          {isUnread && (
            <span className="chat-badge chat-badge--inline" aria-label={`${unreadCount} unread messages`}>
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
