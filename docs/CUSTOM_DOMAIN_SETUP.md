# Custom domains

A merchant saves the domain in Settings > Custom domain and adds one kind of DNS record at the
company that sold it:

| Type | Host | Value |
| --- | --- | --- |
| A | `@` and `www` (or `shop` for `shop.example.com`) | `153.92.223.119` |

Everything after that is automatic. `customDomainCertificateService.js` runs every 5 minutes in the
live backend and, for each saved domain:

1. writes `/etc/nginx/sites-available/<domain>.conf` from `apps/backend/config/customDomain.nginx.conf`;
2. checks that the name reaches this server, the way Let's Encrypt checks it;
3. asks for the certificate, and adds `www` later if it starts to point here later.

Certbot's own timer renews the certificates.

- **A CNAME to maxp.online does not work.** That name is behind Cloudflare, which refuses other
  people's domains. On Cloudflare, the merchant sets the record to "DNS only".
- Site files without the "Managed by MaxP" first line were set up by hand and are never changed.
- A refused certificate is asked for again after 1, 2, 4 ... 24 hours. The reason is in
  `/var/lib/maxp/custom-domains.json` and in the backend log under `[CUSTOM-DOMAIN]`; delete the
  domain from that file to try again at once.
- Disconnecting a domain leaves its site file and certificate on the server.
