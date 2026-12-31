using System.Collections.Concurrent;

namespace server.Services;

public class SessionRevocationService
{
    private readonly ConcurrentDictionary<string, DateTime> _revokedTokens = new();

    public void Revoke(string jti, DateTime expiresAtUtc)
    {
        if (string.IsNullOrWhiteSpace(jti)) return;

        CleanupExpired();
        _revokedTokens[jti] = expiresAtUtc;
    }

    public bool IsRevoked(string? jti)
    {
        if (string.IsNullOrWhiteSpace(jti)) return false;

        if (!_revokedTokens.TryGetValue(jti, out var expiresAt))
            return false;

        if (expiresAt <= DateTime.UtcNow)
        {
            _revokedTokens.TryRemove(jti, out _);
            return false;
        }

        return true;
    }

    private void CleanupExpired()
    {
        var now = DateTime.UtcNow;
        foreach (var entry in _revokedTokens)
        {
            if (entry.Value <= now)
                _revokedTokens.TryRemove(entry.Key, out _);
        }
    }
}
