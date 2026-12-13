"""URL safety: SSRF (per-hop), DNS validation, paywall/domain policy.

Every hop of a redirect is validated before it is fetched, and the hostname is
resolved and checked against the non-public ranges on every request. This blocks
the classic "public site redirects to 169.254.169.254" and DNS-rebinding-to-
private attacks. Residual TOCTOU between the DNS check and the TCP connect is
mitigated at the network layer (egress rules), not here.
"""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

BOT_USER_AGENT = "MaxP-Bot/1.0 (+https://maxp.online/bot; bot@maxp.online)"

PAYWALLED_DOMAINS = (
    "wsj.com",
    "ft.com",
    "bloomberg.com",
    "nytimes.com",
    "economist.com",
    "theinformation.com",
    "hbr.org",
    "barrons.com",
    "medium.com",
    "businessinsider.com",
)

_LOCAL_HOSTS = {
    "localhost",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata",
}


class FetchBlockedError(Exception):
    """Raised when a URL must never be fetched (policy or SSRF)."""

    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code
        self.message = message or code


def _is_blocked_ip(raw_ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(raw_ip)
    except ValueError:
        return True

    mapped = getattr(addr, "ipv4_mapped", None)
    if mapped is not None:
        addr = mapped

    if (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    ):
        return True
    if isinstance(addr, ipaddress.IPv4Address) and addr in ipaddress.ip_network("100.64.0.0/10"):
        return True
    return not addr.is_global


def resolve_public_addresses(hostname: str, port: int | None = None) -> list[str]:
    """Resolve a hostname and reject it if ANY answer is non-public.

    Rejecting on any answer (not just the first) prevents a split-horizon DNS
    answer from sneaking a private address past the check.
    """
    host = (hostname or "").strip().lower().rstrip(".")
    if not host or host in _LOCAL_HOSTS or host.endswith((".local", ".internal")):
        raise FetchBlockedError("SSRF_BLOCKED", f"Host not allowed: {hostname}")

    try:
        infos = socket.getaddrinfo(host, port or 443, proto=socket.IPPROTO_TCP)
    except OSError as exc:
        raise FetchBlockedError("DNS_FAILED", str(exc)[:160]) from exc

    addresses = sorted({info[4][0] for info in infos})
    if not addresses:
        raise FetchBlockedError("DNS_FAILED", f"No addresses for {host}")
    for address in addresses:
        if _is_blocked_ip(address):
            raise FetchBlockedError("SSRF_BLOCKED", f"Non-public address for {host}: {address}")
    return addresses


def check_url(url: str, *, resolve: bool = True) -> str:
    """Validate scheme/host and (optionally) DNS answers. Returns the hostname."""
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in {"http", "https"}:
        raise FetchBlockedError("SSRF_BLOCKED", "Only HTTP/HTTPS allowed")
    if parsed.username or parsed.password:
        raise FetchBlockedError("SSRF_BLOCKED", "Credentials in URL are not allowed")
    host = (parsed.hostname or "").lower()
    if not host:
        raise FetchBlockedError("INVALID_URL", "Missing hostname")
    if _is_blocked_ip(host) if _looks_like_ip(host) else host in _LOCAL_HOSTS:
        raise FetchBlockedError("SSRF_BLOCKED", f"Host not allowed: {host}")
    hostname_blocked = host.endswith((".local", ".internal", ".localhost"))
    if hostname_blocked or host == "localhost":
        raise FetchBlockedError("SSRF_BLOCKED", f"Host not allowed: {host}")
    if resolve:
        resolve_public_addresses(host, parsed.port)
    return host


def _looks_like_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def is_paywalled(hostname: str) -> bool:
    host = (hostname or "").lower().rstrip(".")
    return any(host == domain or host.endswith("." + domain) for domain in PAYWALLED_DOMAINS)


def host_is_private(hostname: str) -> bool:
    """Boolean predicate kept for security regressions (former web._is_private_host).

    Literal IPs and local names are decided lexically; other hostnames are
    resolved and any non-public answer marks the host as private. Unresolvable
    hostnames fall back to the lexical checks (the fetch path itself raises
    DNS_FAILED before connecting).
    """
    host = (hostname or "").strip().strip("[]").lower()
    if not host:
        return True
    if host in _LOCAL_HOSTS or host.endswith((".local", ".internal", ".localhost")):
        return True
    if _looks_like_ip(host):
        return _is_blocked_ip(host)
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError:
        return False
    for info in infos:
        address = info[4][0]
        if _is_blocked_ip(address):
            return True
    return False


def domain_allowed(hostname: str, allow: set[str], deny: set[str]) -> bool:
    """Deny wins over allow. Empty allow-list means "any public host"."""
    host = (hostname or "").lower().rstrip(".")
    if not host:
        return False
    for blocked in deny:
        blocked = blocked.lower().strip()
        if blocked and (host == blocked or host.endswith("." + blocked)):
            return False
    if not allow:
        return True
    for allowed in allow:
        allowed = allowed.lower().strip()
        if allowed and (host == allowed or host.endswith("." + allowed)):
            return True
    return False
