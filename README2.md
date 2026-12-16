# RetailIQ: Local Run and AWS EC2 Deployment

This guide covers running RetailIQ locally and deploying the full Docker Compose stack to an AWS EC2 Linux host. The EC2 host runs the frontend, API, ML service, and MongoDB; Caddy provides public HTTPS in front of the frontend.

> **Free Tier warning:** AWS Free Tier offers, account eligibility, and credits vary by signup date and region, and may be time-limited. RetailIQ runs four containers, including a Python/OpenCV service; a 1-GB micro instance is not a suitable target. A 2-GB instance is a demo minimum, and may be billable; video analysis may need more memory. Storage, public IPv4, data transfer, DNS/domain registration, and other resources can also incur charges. Check the [AWS Free Tier terms](https://aws.amazon.com/free/), [EC2 pricing](https://aws.amazon.com/ec2/pricing/), and [AWS Pricing Calculator](https://calculator.aws/) before launching. Do not proceed if your requirement is guaranteed $0 and your account does not explicitly cover the required resources.

## Requirements

- Git
- Docker Desktop with Docker Compose, for the recommended local run
- Node.js 22 and Python 3.12+ only if running tests or services directly on your computer
- An AWS account with permission to create EC2, security groups, and billing alerts
- A domain name for public HTTPS (domain registration may cost extra)
- Git and Docker Compose on the EC2 host
- Optional Google OAuth credentials if Google sign-in is required

## Run locally with Docker Compose

Run these commands in PowerShell from the repository root.

### 1. Prepare private local settings

Create `.env` only if you do not already have one:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set different random values for `JWT_SECRET`, `INTERNAL_API_KEY`, and `MONGO_PASSWORD`. Generate a candidate by running this command separately for each value:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use an alphanumeric value for `MONGO_PASSWORD`, because the Compose MongoDB URI includes it directly. Keep `.env` private; never commit it or share its secrets. Google OAuth and the assistant's optional LLM key can stay blank for a basic local run.

### 2. Build and start the application

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Wait until `mongo`, `ml-service`, `backend`, and `frontend` show **healthy**. Then open [http://localhost:8080](http://localhost:8080) and check the health endpoints:

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:8080/healthz
Invoke-RestMethod http://localhost:8080/api/health
```

If port 8080 is already in use, use another port in the current PowerShell window:

```powershell
$env:WEB_PORT = '8081'
docker compose --env-file .env up --build -d
Invoke-WebRequest -UseBasicParsing http://localhost:8081/healthz
Invoke-RestMethod http://localhost:8081/api/health
```

Open [http://localhost:8081](http://localhost:8081). The port override is temporary and applies only to that PowerShell window.

### 3. Sign in and add demo data

On a new database, register an account in the app. To use the local demo login, register:

- Email: `demo@retailiq.local`
- Password: `RetailIQ-Demo-2026!`

Then seed that account with synthetic products and sales:

```powershell
docker compose --env-file .env exec -T backend node scripts/seed-demo.js demo@retailiq.local --with-sales
```

The seed command requires the account to exist first and refuses to seed an account that already has products. Do not add `--reset` unless you deliberately want to delete that account's products, sales, and forecasts. The demo credentials and data are for local evaluation only; change the password and remove synthetic data before any public use.

### 4. Useful Docker commands

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
docker compose --env-file .env logs --tail 100
docker compose --env-file .env logs -f backend
docker compose --env-file .env logs -f ml-service
docker compose --env-file .env restart backend
docker compose --env-file .env down
```

`down` stops the services but preserves the MongoDB volume. To permanently remove the local database and all its data:

```powershell
docker compose --env-file .env down --volumes
```

## Run locally without Docker

Use three terminals and a local MongoDB instance or a MongoDB Atlas URI. Set `MONGO_URI`, `JWT_SECRET`, and `INTERNAL_API_KEY` in `backend\.env`; the backend and ML service must use the same internal key.

### Backend terminal

```powershell
if (!(Test-Path .\backend\.env)) { Copy-Item .\backend\.env.example .\backend\.env }
notepad .\backend\.env
Set-Location .\backend
npm ci
npm run dev
```

### ML service terminal

```powershell
Set-Location .\ml-service
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:INTERNAL_API_KEY = 'the-same-value-as-backend'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend terminal

```powershell
Set-Location .\frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` requests to the backend at port 5000. The backend's `ML_SERVICE_URL` should be `http://localhost:8000`.

## Run tests and build checks

With Docker Compose running, this runs the complete backend suite, including its MongoDB integration test:

```powershell
docker compose --env-file .env exec -T backend node --test
```

Run the ML tests from the ML service directory after installing its requirements:

```powershell
Set-Location .\ml-service
.\.venv\Scripts\python.exe -m pytest -q .\tests
Set-Location ..
```

Build the frontend for production:

```powershell
Set-Location .\frontend
npm ci
npm run build
Set-Location ..
```

Validate Docker configuration without starting containers:

```powershell
docker compose --env-file .env config --quiet
```

## API endpoints

The browser uses the same-origin `/api` proxy. Health checks are public; other routes require login, and state-changing requests require CSRF verification.

| Method and path | Purpose |
|---|---|
| `GET /healthz` | Frontend/Nginx health |
| `GET /api/health` | Backend health |
| `GET /api/auth/csrf`, `GET /api/auth/providers`, `GET /api/auth/google`, `GET /api/auth/google/callback` | CSRF challenge, enabled sign-in providers, optional Google sign-in |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` | Account and session |
| `GET/POST /api/products`, `GET/PUT/DELETE /api/products/:id` | Product catalog |
| `POST /api/products/import`, `GET /api/products/export.csv` | Product CSV import/export |
| `GET /api/sales`, `GET /api/sales/imports`, `POST /api/sales/import/preview`, `POST /api/sales/import`, `POST /api/sales/imports/:importId/undo` | Sales and CSV imports |
| `GET /api/inventory/risks`, `GET /api/inventory/slow-moving`, `GET /api/inventory/movements`, `POST /api/inventory/adjustments` | Inventory insights and stock ledger |
| `GET/POST /api/suppliers`, `PUT/DELETE /api/suppliers/:id` | Supplier directory |
| `GET/POST /api/purchase-orders`, `POST /api/purchase-orders/:id/order`, `/receive`, `/cancel` | Purchase orders |
| `GET /api/forecasts`, `GET /api/forecasts/evaluation`, `GET /api/forecasts/:productId`, `POST /api/forecasts/generate` | Demand forecasts |
| `GET /api/dashboard`, `POST /api/assistant/chat` | Dashboard and assistant |
| `GET /api/video`, `POST /api/video/upload`, `POST /api/video/live`, `GET /api/video/live/:sessionId`, `POST /api/video/live/:sessionId/stop` | Video analysis and authorized live-camera workflows |

The ML service is an internal service called by the backend. Its routes are `GET /health`, `POST /forecast`, `POST /video/upload`, `POST /video/live`, `GET /video/live/{session_id}`, and `POST /video/live/{session_id}/stop`.

Quick health checks from PowerShell:

```powershell
Invoke-RestMethod http://localhost:8080/api/health
Invoke-RestMethod http://localhost:8080/api/auth/providers
```

## Deploy on AWS EC2 with Docker Compose

This deployment uses one Linux VM and the repository's existing `docker-compose.yml`. It keeps MongoDB on the same host in a Docker volume, so you do not need a separate database service. It is intended for a private demo with synthetic data, not a production store. The VM's root disk is the only database copy unless you configure and test backups.

### 1. Check eligibility and set billing safeguards

1. In the AWS Billing console, confirm what Free Tier plan, credits, and EC2 offers apply to your account and chosen region. AWS Free Tier is not a guarantee that every resource below is free for the life of the app.
2. Set an AWS Budget and billing alerts before creating resources. Alerts notify you; they do **not** automatically stop resources or cap charges.
3. This stack needs at least 2 GB RAM for a small demo. Choose an EC2 instance only if the AWS launch page confirms its current eligibility for your account; a 1-GB `t3.micro` is not recommended. Use at least 4 GB for video analysis, and expect this to be billable unless your account's credits or offers explicitly cover it.
4. Budget for an EBS disk, a public IPv4 address, outbound data, and a domain. A stable Elastic IP can have separate charges. Check the current prices before continuing.

If you cannot accept possible charges, stop here rather than launching an instance. A billing alert is not a spending limit.

### 2. Create and secure the EC2 host

1. In the EC2 console, launch an Ubuntu Server 24.04 LTS 64-bit instance in a region near your users. Select adequate memory as above and a modest encrypted gp3 root volume (20 GiB is a reasonable starting point for a demo; Docker images and database data use it).
2. Create a security group with inbound rules for:
   - SSH (TCP 22) from **My IP** only.
   - HTTP (TCP 80) and HTTPS (TCP 443) from the internet for Caddy and certificate issuance.
3. Do **not** expose ports 8080, 5000, 8000, or 27017. The API, ML service, and MongoDB should remain on the private Docker network.
4. Before relying on the deployment, create a DNS `A` record for your domain pointing to the instance's public IPv4 address. If that address changes after a stop/start, update DNS; an Elastic IP avoids that but may add cost.

Download and protect the EC2 SSH key when prompted. Connect from PowerShell using the key path and public IP shown in the EC2 console:

```powershell
ssh -i .\your-ec2-key.pem ubuntu@YOUR_EC2_PUBLIC_IP
```

### 3. Install Docker and get the project

On the EC2 host, install Docker Engine and its Compose plugin using the [official Docker Ubuntu instructions](https://docs.docker.com/engine/install/ubuntu/). Add the `ubuntu` login to the Docker group so it can run the commands below, then disconnect and reconnect to apply the group change:

```bash
sudo usermod -aG docker ubuntu
exit
```

Docker group membership grants root-equivalent access. After reconnecting, verify `docker --version` and `docker compose version`.

Clone the repository and create the private environment file:

```bash
git clone https://github.com/Ahtisham2486/koshurProject.git retailiq
cd retailiq
cp .env.example .env
chmod 600 .env
nano .env
```

If the repository is private, use a protected SSH deploy key; do not put a GitHub token in the clone URL or shell history. In `.env`, set unique random values for `MONGO_PASSWORD`, `JWT_SECRET`, and `INTERNAL_API_KEY`. For each secret, generate a different value with `openssl rand -hex 32`; keep the output in a password manager and never paste it into Git or chat. Set these deployment values:

```dotenv
WEB_PORT=127.0.0.1:8080
APP_ORIGIN=https://retail.example.com
GOOGLE_REDIRECT_URI=https://retail.example.com/api/auth/google/callback
RTSP_ALLOWED_HOSTS=
```

Replace `retail.example.com` with your actual hostname. Leave the Google redirect URI unused unless you enable Google sign-in; if enabled, register that exact callback in Google Cloud. Leave `RTSP_ALLOWED_HOSTS` blank unless you deliberately configure and secure camera access. Do not add a public MongoDB port.

### 4. Build and start the app

From the project directory on EC2, validate the Compose file, build one image at a time to reduce peak memory use, and start the stack:

```bash
docker compose --env-file .env config --quiet
docker compose --env-file .env build --parallel 1
docker compose --env-file .env up -d
docker compose --env-file .env ps
```

Wait until `mongo`, `ml-service`, `backend`, and `frontend` report healthy. Check logs if a container exits:

```bash
docker compose --env-file .env logs --tail 100
```

The database is stored in the `mongo_data` Docker volume on the EC2 disk. `docker compose down` preserves it; `docker compose down --volumes` permanently deletes it.

### 5. Put HTTPS in front of the app

Install Caddy on Ubuntu using its [official instructions](https://caddyserver.com/docs/install#debian-ubuntu-raspbian). Make sure the domain's DNS points to the EC2 public IP and the security group allows inbound ports 80 and 443. Edit `/etc/caddy/Caddyfile` and add:

```caddy
retail.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Replace the example hostname, then validate/reload Caddy:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy obtains and renews HTTPS certificates automatically when DNS and inbound connectivity are correct. Do not make port 8080 public. HTTPS is required for the app's production secure login cookies.

### 6. Verify and create the first account

From PowerShell on your computer, replace the example hostname:

```powershell
$webUrl = 'https://retail.example.com'
curl.exe -fsS "$webUrl/healthz"
curl.exe -fsS "$webUrl/api/health"
```

The first request should return `ok`; the second should return API health JSON. Open the HTTPS URL, register a new account, then test login and a basic product operation. Forecasting also requires sales history and a healthy ML container. Test video processing only when the VM has sufficient memory.

### Maintenance, persistence, and cleanup

- To deploy a reviewed update, connect to the host, back up the database, run `git pull --ff-only`, then run `docker compose --env-file .env up --build -d`. Do not overwrite or commit `.env`.
- Uploaded videos and other files in containers are temporary. Keep database backups outside the EC2 instance and test a restore; the Docker volume alone does not protect against disk or instance loss.
- Check EC2, EBS, IPv4, data-transfer, and domain costs in AWS Billing. Stopping an instance can stop compute charges but does not necessarily stop storage or address charges. Removing resources can permanently delete data; take and verify a backup before deleting the instance or volume.
- This single-host demo has no high availability, automatic database backup, or production monitoring. Do not use real store/customer data until you have a security review, tested backups, recovery plan, and a suitable paid hosting budget.

Useful current references: [AWS Free Tier](https://aws.amazon.com/free/), [EC2 pricing](https://aws.amazon.com/ec2/pricing/), [AWS Pricing Calculator](https://calculator.aws/), and [Docker Engine for Ubuntu](https://docs.docker.com/engine/install/ubuntu/).
