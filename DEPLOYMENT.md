# CI/CD

The pipeline is in [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml) and runs on GitHub Actions.

| When | What runs |
|---|---|
| Pull request to `main` | Install, lint, test, build. The build is kept as an artifact for 30 days. |
| Push (or merge) to `main` | The same, then **deploy** the build to the server over SSH. |
| Actions → CI/CD → **Run workflow** | Build and deploy the chosen branch now. |

- **Lint errors** fail the run; warnings are allowed (there are many old `==` warnings).
- **Tests** run with `--passWithNoTests`. Before adding tests, install `@testing-library/jest-dom`; `src/setupTests.js` imports it.
- **Build** always uses the production API (`REACT_APP_ENV=production`).

## One-time setup

### 1. On the server

The pipeline logs in with a **username and password**. Use a user that may write only to the site's folder, not root, and give it a long, unique password.

```bash
# as root, on the server
adduser deploy                            # set a strong password when asked
mkdir -p /var/www/admin.owatts            # the site's own folder (DEPLOY_PATH)
chown -R deploy:deploy /var/www/admin.owatts
```

The server must accept password logins over SSH. In `/etc/ssh/sshd_config` (or a file in `/etc/ssh/sshd_config.d/`), make sure this is set, then reload SSH:

```bash
PasswordAuthentication yes
# then: systemctl reload ssh   (or sshd, depending on the system)
```

To let the pipeline check it is talking to your server, get the server's host key from your own machine:

```bash
ssh-keyscan -p 22 66.29.130.36          # output = SSH_KNOWN_HOSTS below
```

`DEPLOY_PATH` must be a folder that holds **only this app**. Each deploy deletes files there that aren't in the new build (except `.well-known/`).

### 2. Web server

**Apache:** point the site's `DocumentRoot` at `DEPLOY_PATH`. Allow the `.htaccess` that ships with the app ([public/.htaccess](public/.htaccess)): it sends deep links such as `/dashboard/devices` to `index.html` and sets cache headers.

```apache
<Directory /var/www/admin.owatts>
    AllowOverride All
    Require all granted
</Directory>
```

Then enable the modules and reload:

```bash
a2enmod rewrite headers
systemctl reload apache2
```

**Nginx** (instead of Apache):

```nginx
root /var/www/admin.owatts;
location / { try_files $uri /index.html; }
location = /index.html { add_header Cache-Control "no-cache"; }
location /static/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

### 3. On GitHub

Go to repository **Settings → Environments → New environment** and create one named `production`. Add these **secrets** to it:

| Secret | Example | Required |
|---|---|---|
| `SSH_HOST` | `66.29.130.36` | yes |
| `SSH_USER` | `deploy` | yes |
| `SSH_PASSWORD` | the `deploy` user's password | yes |
| `DEPLOY_PATH` | `/var/www/admin.owatts` | yes |
| `SSH_KNOWN_HOSTS` | output of `ssh-keyscan` above | recommended. Without it, the pipeline trusts whatever host key the server presents. |
| `SSH_PORT` | `22` | no (default 22) |

Then add these as **repository variables** under **Settings → Secrets and variables → Actions → Variables → New repository variable**. Don't put them on the `production` environment: the build job reads `API_URL_PRODUCTION` and doesn't use that environment.

| Variable | Example | Purpose |
|---|---|---|
| `SITE_URL` | `https://admin.owattspay.net` | After deploying, checks that the site and a deep link load. It's also shown as the environment's link. |
| `API_URL_PRODUCTION` | `http://66.29.130.36:5016/api/v2` | API the build uses. When unset, the app's built-in default is used (`http://66.29.130.36:5016/api/v2`). |

Optional, in the `production` environment:

- **Required reviewers:** someone must approve each deploy.
- **Deployment branches:** restrict deploys to `main`.

Optional, under **Settings → Branches**: protect `main` and require the **Lint, test and build** check before merging.

## Rolling back

Open **Actions → CI/CD**, pick the last good run on `main`, and choose **Re-run jobs → Deploy to server**. It redeploys that run's build, which is kept for 30 days.

## Things to know

- **HTTPS and the API.** If the admin site is served over `https://`, browsers block calls to the `http://` API (mixed content). Serve the API over HTTPS (for example `https://iot2.owattspay.net/api/v2` once its 403 is fixed) and set `API_URL_PRODUCTION` to it.
- **Installing packages.** `.npmrc` sets `legacy-peer-deps=true` because `react-chartjs-2@5.2.0` declares React ≤ 18 while the app uses React 19. Upgrading `react-chartjs-2` to a release that supports React 19 would remove the need for it.
- **Lock files.** The repo has both `package-lock.json` and `pnpm-lock.yaml`. CI uses npm, so keep `package-lock.json` up to date (`npm install`) when you change dependencies.
