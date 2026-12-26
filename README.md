# Onboard — self-hosted employee onboarding portal (demo)

HR/IT publish onboarding materials (PDF, video, image, link) and optional quizzes in Django admin. New joiners work through a checklist, review each material, and either click **Mark complete** or pass its quiz. HR tracks progress per joiner and exports it as CSV.

Files live in a private MinIO bucket and reach the browser only through short-lived (15-min) presigned URLs. They are never public and never streamed through Django.

## Features

- **Joiner checklist** grouped by chapter, with per-material status (not started → in progress → completed) and a progress bar.
- **Review-gated completion**:
  - PDFs render page by page with vendored PDF.js and unlock *Mark complete* at the last page.
  - Videos unlock when playback ends.
- **Quizzes** (one per material, single-answer). Each quiz has a pass mark (default 80%) and unlimited retakes, and a failed retake never undoes a pass.
- **Chapter locks**: a material can stay locked until the rest of its chapter is completed.
- **Admin reporting**:
  - One row per joiner showing completed / total.
  - CSV export of filtered or selected joiners, with CSV-formula-injection-safe cells.
- **Security-first defaults**:
  - CSP with `script-src 'self'` (no inline JS).
  - Private bucket with presigned media.
  - Uploads checked by extension and magic bytes.
  - Separate admin and joiner sessions.
  - HSTS and secure cookies behind TLS.
  - No CDNs; fonts and JS are self-hosted.

## Stack

```
browser ──► nginx :8001 ──► Django 5.2 / gunicorn :8000 ──► Postgres 16
                │                                      └──► MinIO (S3 API, private bucket)
                └── /media/  (presigned GETs proxied straight to MinIO)
```

The app runs as four Docker Compose services on one host. The frontend is Django templates, Tailwind v4 (compiled at image build, no Node on the host) and a little vanilla JS.

---

## Static demo (no server)

[`demo/`](demo) holds a clickable demo of the new joiner's side, with sample data and no backend. `demo/dist/` is the finished site and can be copied to any static host. See [`demo/README.md`](demo/README.md).

## Quick start (local demo)

Requires Docker Engine with the Compose v2 plugin and free ports **8001** and **127.0.0.1:9001**.

```bash
git clone https://github.com/mymaples/onboard.git
cd onboard
cp .env.example .env
```

Edit `.env` for a local, plain-http run:

```dotenv
POSTGRES_PASSWORD=<any strong password>
MINIO_ROOT_USER=<any name>
MINIO_ROOT_PASSWORD=<at least 8 chars>
MINIO_PUBLIC_ENDPOINT=http://localhost:8001
DJANGO_SECRET_KEY=<output of: python3 -c "import secrets;print(secrets.token_urlsafe(64))">
DJANGO_DEBUG=False
DJANGO_HTTPS=False
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
DJANGO_CSRF_TRUSTED_ORIGINS=http://localhost:8001
```

Start the stack and load the demo data:

```bash
docker compose up --build -d
docker compose exec web python manage.py seed_demo --password 'Choose-A-Demo-Pass-1'
```

Open <http://localhost:8001>.

### Demo accounts

| Username | Role | State |
|---|---|---|
| `alice` | joiner | finished everything, both quizzes passed |
| `ben` | joiner | part-way: one quiz failed, the chapter-1 quiz still locked |
| `chloe` | joiner | not started |
| `demo-admin` | HR/IT staff | `/admin/`: materials, quizzes, joiner progress, CSV export |

All four use the password you passed to `--password`. Without `--password`, the command reads `$DEMO_PASSWORD`, or else generates a random password and prints it once.

### About the demo data

- `seed_demo` creates six sample materials across two chapters: a generated 3-page PDF, a generated PNG floor plan, a YouTube video, a locked PDF with a quiz, a security PDF with a quiz, and a Wikipedia link.
- It also creates the users and their progress listed above.
- It is opt-in and idempotent. Re-running it resets the demo joiners' progress and never duplicates materials.
- It **refuses to run if any non-demo user exists**, so demo logins can't be added to a real installation by accident. `--force` overrides this.

To reset everything: `docker compose down -v && docker compose up -d`, then seed again.

---

## Configuration

Settings live in `.env`. Compose refuses to start if the required passwords are missing.

| Var | Required | What to set |
|---|---|---|
| `POSTGRES_DB` / `POSTGRES_USER` | no | defaults `onboard` / `onboard` |
| `POSTGRES_PASSWORD` | **yes** | any strong password (reachable only inside the Compose network) |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | **yes** | MinIO credentials; password ≥ 8 chars |
| `MINIO_BUCKET` | no | default `onboard-media`; created automatically on first boot |
| `MINIO_PUBLIC_ENDPOINT` | **yes** | the single browser-facing base URL (see below) |
| `DJANGO_SECRET_KEY` | **yes** | a long random string |
| `DJANGO_DEBUG` | **yes** | keep `False` unless developing locally |
| `DJANGO_HTTPS` | no | default `True` (Secure cookies, SSL redirect, HSTS). Set `False` only for plain-http local/LAN use |
| `DJANGO_ALLOWED_HOSTS` | **yes** | comma-separated hostnames/IPs, e.g. `localhost,127.0.0.1,<server-ip>` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | **yes** | comma-separated `scheme://host:port`, exactly as typed in the browser |

> **Use one address everywhere.** Media URLs are signed for exactly one host, so `MINIO_PUBLIC_ENDPOINT`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` and the browser's address bar must agree, **including the port**. For other devices on a LAN, use `http://<server-ip>:8001` everywhere, and browse that address from the server too.

### Real content

- Create an HR/IT admin: `docker compose exec web python manage.py createsuperuser`.
- Add materials, quizzes and questions in `/admin/`. Each question needs exactly one correct choice.
- Add joiners as users with **staff status unchecked**. Every active material appears on every joiner's checklist.

## Production notes

1. **Terminate TLS in a reverse proxy** in front of `:8001`, and forward `X-Forwarded-Proto: https`.
2. **Keep `DJANGO_DEBUG=False` and `DJANGO_HTTPS=True`**, then run `docker compose run --rm web python manage.py check --deploy`.
3. **Set the domain in three places:**
   - `MINIO_PUBLIC_ENDPOINT=https://your-domain`
   - the same origin in `DJANGO_CSRF_TRUSTED_ORIGINS`
   - the host in `DJANGO_ALLOWED_HOSTS`
4. **Put SSO / an access proxy in front of `/admin/`.** There is no app-level login throttle.
5. **Give the app a MinIO service account limited to the one bucket** instead of root credentials.
6. **Keep the MinIO console private.** It is bound to `127.0.0.1:9001`; reach it over an SSH tunnel.
7. **Back up both volumes:**
   - `pgdata` for metadata and progress, e.g. `docker compose exec db pg_dump -U onboard onboard > backup.sql`
   - `minio-data` for the uploaded files

## Troubleshooting

| Symptom | Fix |
|---|---|
| "CSRF verification failed" on login | Add the exact origin to `DJANGO_CSRF_TRUSTED_ORIGINS`. Over plain http, set `DJANGO_HTTPS=False`. |
| Video/PDF blank, or "no supported format" | `MINIO_PUBLIC_ENDPOINT` doesn't match the address bar. Fix it, then `docker compose up -d`. |
| `DisallowedHost` | Add the host to `DJANGO_ALLOWED_HOSTS`. |
| Admin login rejects a joiner | `/admin/` is for staff only. Joiners use `/`. |
| Code changes don't show | Code is baked into the image: `docker compose build web && docker compose up -d`. |

## Development

```bash
docker compose exec -T web python manage.py test core           # test suite (46 tests)
docker compose run --rm web python manage.py makemigrations      # after model changes (migrate runs on startup)
docker compose exec nginx nginx -t                               # validate proxy config
docker compose down -v                                           # stop and delete all data
```

Edit styles only in `web/assets/tailwind.css` and the templates; `web/static/css/app.css` is generated. Page JS lives in `web/static/js/`, and the CSP forbids inline scripts.

Code comments reference review IDs such as `SEC-…`, `BUS-…` and `COM-…`. These are findings from the security, business-logic and accessibility audits run during development.

## Project docs

| File | Purpose |
|---|---|
| `prd.md` | Product requirements |
| `tech-stack.md` | Stack and architecture summary |
| `DESIGN.md` | Visual design system ("Warm Welcome" theme) |

## Third-party

- [PDF.js](https://mozilla.github.io/pdf.js/) 4.6.82 (Apache-2.0), vendored in `web/static/vendor/`.
- Inter and Bricolage Grotesque fonts (SIL OFL), self-hosted in `web/static/fonts/`.

## License

[MIT](LICENSE)
